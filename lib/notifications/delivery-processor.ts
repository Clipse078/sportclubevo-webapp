import {
  NotificationChannel,
  NotificationDeliveryStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  NOTIFICATION_EMAIL_DELIVERY_BATCH_SIZE,
  TASK_ASSIGNMENT_EMAIL_DELAY_MS,
  NOTIFICATION_EMAIL_MAX_ATTEMPTS,
  NOTIFICATION_EMAIL_PROCESSING_LEASE_MS,
  NOTIFICATION_LOG_PREFIX,
} from "./constants";
import {
  isSponsorReminderEmailCurrent,
  SPONSOR_CONTRACT_EXPIRY,
} from "@/lib/sponsoring/sponsor-reminder-email-eligibility";
import { buildNotificationAbsoluteHref } from "./internal-href";
import { isRequirementNotice, requirementNoticeEmailDestination, requirementNoticeEmailCopy } from "./requirement-change-access";
import { isTaskDeliveryNotice, taskEmailDeliveryBlockReason, taskEmailPreview } from "./task-email-delivery";
import {
  getNotificationEmailProvider,
  NotificationEmailProviderError,
} from "./email/notification-email-provider";

export type ProcessPendingDeliveriesResult = {
  examined: number;
  sent: number;
  failed: number;
  skipped: number;
  claimed: number;
};

type DeliveryRow = Prisma.NotificationDeliveryGetPayload<{
  include: {
    notification: {
      include: {
        recipient: { select: { email: true } };
        tenant: { select: { name: true, locale: true, timezone: true } };
      };
    };
  };
}>;

export async function processPendingNotificationDeliveries(
  batchSize = NOTIFICATION_EMAIL_DELIVERY_BATCH_SIZE,
  now = new Date(),
): Promise<ProcessPendingDeliveriesResult> {
  return processPendingEmailNotificationDeliveries(batchSize, now);
}

export async function processPendingEmailNotificationDeliveries(
  batchSize = NOTIFICATION_EMAIL_DELIVERY_BATCH_SIZE,
  now = new Date(),
): Promise<ProcessPendingDeliveriesResult> {
  await recoverStaleProcessingDeliveries(now);
  const assignmentCutoff = new Date(now.getTime() - TASK_ASSIGNMENT_EMAIL_DELAY_MS);

  const candidates = await prisma.notificationDelivery.findMany({
    where: {
      channel: NotificationChannel.EMAIL,
      status: { in: [NotificationDeliveryStatus.PENDING, NotificationDeliveryStatus.FAILED] },
      attemptCount: { lt: NOTIFICATION_EMAIL_MAX_ATTEMPTS },
      // Filter BEFORE take so fresh task assignments never starve unrelated mail.
      // Existing persisted rows are treated the same; no new delivery is backfilled.
      OR: [
        { createdAt: { lte: assignmentCutoff } },
        { notification: { is: { type: { notIn: ["TASK_ASSIGNED", "SUBTASK_ASSIGNED"] } } } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: batchSize,
    include: {
      notification: {
        include: {
          recipient: { select: { email: true } },
          tenant: { select: { name: true, locale: true, timezone: true } },
        },
      },
    },
  });

  const summary: ProcessPendingDeliveriesResult = {
    examined: candidates.length,
    sent: 0,
    failed: 0,
    skipped: 0,
    claimed: 0,
  };

  const provider = getNotificationEmailProvider();

  for (const delivery of candidates) {
    const claimed = await claimDelivery(delivery);
    if (!claimed) continue;
    summary.claimed += 1;

    try {
      const recipientEmail = delivery.notification.recipient.email?.trim();
      const obsolete = delivery.notification.type === SPONSOR_CONTRACT_EXPIRY
        && !await isSponsorReminderEmailCurrent(delivery.notification);
      const taskBlock = recipientEmail && !obsolete
        ? isTaskDeliveryNotice(delivery.notification) && delivery.tenantId !== delivery.notification.tenantId
          ? "TASK_ACCESS_REVOKED"
          : await taskEmailDeliveryBlockReason(delivery.notification, new Date(), recipientEmail)
        : null;
      const requirementType = delivery.notification.type;
      const isRequirement = isRequirementNotice(requirementType) || delivery.notification.entityType==="REQUIREMENT";
      const requirementHref = isRequirementNotice(requirementType) && recipientEmail && delivery.tenantId === delivery.notification.tenantId
        ? await requirementNoticeEmailDestination(delivery.notification.tenantId, delivery.notification.recipientUserId, delivery.notification.id, recipientEmail, requirementType) : null;
      const requirementBlock = isRequirement && !requirementHref;
      if (!recipientEmail || obsolete || taskBlock || requirementBlock) {
        await prisma.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: NotificationDeliveryStatus.SKIPPED,
            failureCode: obsolete ? "SPONSOR_REMINDER_OBSOLETE" : taskBlock ?? (requirementBlock ? requirementType==="REQUIREMENT_CHANGED" ? "REQUIREMENT_CHANGE_OBSOLETE" : "REQUIREMENT_NOTICE_OBSOLETE" : "MISSING_RECIPIENT_EMAIL"),
          },
        });
        summary.skipped += 1;
        continue;
      }

      const sendResult = await sendDeliveryEmail(provider, delivery, recipientEmail, requirementHref);
      await prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: NotificationDeliveryStatus.SENT,
          deliveredAt: new Date(),
          failureCode: null,
          providerMessageId: sendResult.providerMessageId,
        },
      });
      summary.sent += 1;
      console.info(`${NOTIFICATION_LOG_PREFIX} delivery sent`, {
        deliveryId: delivery.id,
        notificationId: delivery.notificationId,
      });
    } catch (error) {
      const failureCode =
        error instanceof NotificationEmailProviderError
          ? error.code
          : "PROVIDER_FAILURE";
      const attempts = delivery.attemptCount + 1;
      const terminal = attempts >= NOTIFICATION_EMAIL_MAX_ATTEMPTS;

      await prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: terminal
            ? NotificationDeliveryStatus.FAILED
            : NotificationDeliveryStatus.FAILED,
          failureCode: failureCode.slice(0, 120),
        },
      });

      summary.failed += 1;
      console.warn(`${NOTIFICATION_LOG_PREFIX} delivery failed`, {
        deliveryId: delivery.id,
        failureCode,
        attempts,
      });
    }
  }

  return summary;
}

export async function recoverStaleProcessingDeliveries(
  now: Date = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - NOTIFICATION_EMAIL_PROCESSING_LEASE_MS);
  const result = await prisma.notificationDelivery.updateMany({
    where: {
      channel: NotificationChannel.EMAIL,
      status: NotificationDeliveryStatus.PROCESSING,
      lastAttemptAt: { lt: cutoff },
      attemptCount: { lt: NOTIFICATION_EMAIL_MAX_ATTEMPTS },
    },
    data: {
      status: NotificationDeliveryStatus.FAILED,
      failureCode: "PROCESSING_LEASE_EXPIRED",
    },
  });
  return result.count;
}

async function claimDelivery(delivery: DeliveryRow): Promise<boolean> {
  const result = await prisma.notificationDelivery.updateMany({
    where: {
      id: delivery.id,
      status: delivery.status,
      attemptCount: delivery.attemptCount,
      channel: NotificationChannel.EMAIL,
    },
    data: {
      status: NotificationDeliveryStatus.PROCESSING,
      attemptCount: { increment: 1 },
      lastAttemptAt: new Date(),
    },
  });
  return result.count === 1;
}

async function sendDeliveryEmail(
  provider: ReturnType<typeof getNotificationEmailProvider>,
  delivery: DeliveryRow,
  recipientEmail: string,
  requirementHref: string | null,
): Promise<{ providerMessageId: string }> {
  const notification = delivery.notification;
  const absoluteHref = buildNotificationAbsoluteHref(requirementHref ?? notification.href);

  const tenant = notification.tenant;

  const taskPreview = requirementHref && isRequirementNotice(notification.type) ? requirementNoticeEmailCopy(notification.type) : isTaskDeliveryNotice(notification) ? taskEmailPreview(notification.type) : null;
  const deadlineFromBody = taskPreview ? null : notification.body.match(/(?:Fällig|Neue Frist): (.+)$/m)?.[1] ?? null;

  return provider.send({
    tenantId: notification.tenantId,
    to: recipientEmail,
    subject: taskPreview?.title ?? notification.title,
    tenantName: tenant.name,
    platformName: "SportClubEvo",
    notificationTitle: taskPreview?.title ?? notification.title,
    body: taskPreview?.body ?? notification.body.replace(/\n/g, " "),
    deadlineLabel: deadlineFromBody,
    ctaLabel: requirementHref ? "Anforderung öffnen" : "Aufgabe öffnen",
    ctaUrl: absoluteHref,
    idempotencyKey: `notification-email:${delivery.id}`,
  });
}
