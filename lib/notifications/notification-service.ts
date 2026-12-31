import type {
  NotificationEntityType,
  NotificationType,
  Prisma,
} from "@prisma/client";
import {
  NotificationChannel,
  NotificationDeliveryStatus,
} from "@prisma/client";
import { NOTIFICATION_LOG_PREFIX } from "./constants";
import type { NotificationChannelDefaults } from "./defaults";
import { notificationTypeCategory } from "./deduplication";
import { evaluatePushEnabledForNotificationType } from "@/lib/push/push-preference-seam";
import { PUSH_PROVIDER_WEB_PUSH } from "@/lib/push/constants";

export type CreateNotificationInput = {
  tenantId: string;
  recipientUserId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  entityType?: NotificationEntityType;
  entityId?: string;
  requirementNoticeRecipientId?: string;
  assignmentTargetId?: string;
  assignmentStrategyId?: string;
  deduplicationKey: string;
  preferences: NotificationChannelDefaults;
};

export type CreateNotificationResult =
  | { kind: "CREATED"; notificationId: string }
  | { kind: "DEDUPLICATED"; notificationId: string };

function deliveryRows(
  input: {
    tenantId: string;
    notificationId: string;
    notificationType: NotificationType;
    preferences: NotificationChannelDefaults;
  },
): Prisma.NotificationDeliveryCreateManyInput[] {
  const rows: Prisma.NotificationDeliveryCreateManyInput[] = [];

  if (input.preferences.inAppEnabled) {
    rows.push({
      tenantId: input.tenantId,
      notificationId: input.notificationId,
      channel: NotificationChannel.IN_APP,
      status: NotificationDeliveryStatus.SENT,
      deliveredAt: new Date(),
      provider: "IN_APP",
    });
  } else {
    rows.push({
      tenantId: input.tenantId,
      notificationId: input.notificationId,
      channel: NotificationChannel.IN_APP,
      status: NotificationDeliveryStatus.SKIPPED,
      provider: "IN_APP",
      failureCode: "PREFERENCE_DISABLED",
    });
  }

  if (input.preferences.emailEnabled) {
    rows.push({
      tenantId: input.tenantId,
      notificationId: input.notificationId,
      channel: NotificationChannel.EMAIL,
      status: NotificationDeliveryStatus.PENDING,
      provider: "RESEND",
    });
  } else {
    rows.push({
      tenantId: input.tenantId,
      notificationId: input.notificationId,
      channel: NotificationChannel.EMAIL,
      status: NotificationDeliveryStatus.SKIPPED,
      provider: "RESEND",
      failureCode: "PREFERENCE_DISABLED",
    });
  }

  const pushEnabled = evaluatePushEnabledForNotificationType(
    input.notificationType,
    input.preferences,
  );
  if (pushEnabled) {
    rows.push({
      tenantId: input.tenantId,
      notificationId: input.notificationId,
      channel: NotificationChannel.PUSH,
      status: NotificationDeliveryStatus.PENDING,
      provider: PUSH_PROVIDER_WEB_PUSH,
    });
  } else {
    rows.push({
      tenantId: input.tenantId,
      notificationId: input.notificationId,
      channel: NotificationChannel.PUSH,
      status: NotificationDeliveryStatus.SKIPPED,
      provider: PUSH_PROVIDER_WEB_PUSH,
      failureCode: "PREFERENCE_DISABLED",
    });
  }

  return rows;
}

function notificationData(input: CreateNotificationInput): Prisma.NotificationCreateManyInput {
  return {
        tenantId: input.tenantId,
        recipientUserId: input.recipientUserId,
        type: input.type,
        category: notificationTypeCategory(input.type),
        title: input.title,
        body: input.body,
        href: input.href,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        ...(input.entityType === "TASK" && input.entityId ? { taskNoticeTaskId: input.entityId } : {}),
        ...(input.requirementNoticeRecipientId ? { requirementNoticeRecipientId: input.requirementNoticeRecipientId } : {}),
        ...(input.assignmentTargetId ? { assignmentTargetId: input.assignmentTargetId } : {}),
        ...(input.assignmentStrategyId ? { assignmentStrategyId: input.assignmentStrategyId } : {}),
        deduplicationKey: input.deduplicationKey,
      };
}

/** Batch variant for material requirement changes to large audiences.
 * Inserts and delivery rows remain in the caller's transaction. PostgreSQL
 * ON CONFLICT skips existing dedup keys without aborting that transaction.
 * Chunking bounds statement parameter count (and avoids N+1 inserts). */
export async function createNotificationsIdempotentBatch(
  tx: Prisma.TransactionClient, tenantId: string, inputs: CreateNotificationInput[],
): Promise<number> {
  const enabled = inputs.filter(input => input.preferences.inAppEnabled || input.preferences.emailEnabled ||
    evaluatePushEnabledForNotificationType(input.type, input.preferences));
  if (enabled.some(input => input.tenantId !== tenantId)) throw new Error("Cross-tenant notification batch");
  let createdCount = 0;
  for (let offset = 0; offset < enabled.length; offset += 200) {
    const chunk = enabled.slice(offset, offset + 200);
    const byKey = new Map(chunk.map(input => [input.deduplicationKey, input]));
    const rows = await tx.notification.createManyAndReturn({
      data: [...byKey.values()].map(notificationData), skipDuplicates: true,
      select: { id: true, deduplicationKey: true },
    });
    const deliveries = rows.flatMap(row => {
      const input = byKey.get(row.deduplicationKey)!;
      return deliveryRows({ tenantId, notificationId: row.id, notificationType: input.type, preferences: input.preferences });
    });
    if (deliveries.length) await tx.notificationDelivery.createMany({ data: deliveries, skipDuplicates: true });
    createdCount += rows.length;
  }
  return createdCount;
}

export async function createNotificationIdempotent(
  tx: Prisma.TransactionClient,
  input: CreateNotificationInput,
): Promise<CreateNotificationResult | null> {
  if (
    !input.preferences.inAppEnabled &&
    !input.preferences.emailEnabled &&
    !evaluatePushEnabledForNotificationType(input.type, input.preferences)
  ) {
    return null;
  }

  try {
    const created = await tx.notification.create({
      data: notificationData(input),
    });

    await tx.notificationDelivery.createMany({ data: deliveryRows({
      tenantId: input.tenantId,
      notificationId: created.id,
      notificationType: input.type,
      preferences: input.preferences,
    }), skipDuplicates: true });

    console.info(`${NOTIFICATION_LOG_PREFIX} created`, {
      tenantId: input.tenantId,
      recipientUserId: input.recipientUserId,
      type: input.type,
      notificationId: created.id,
    });

    return { kind: "CREATED", notificationId: created.id };
  } catch (error) {
    if (!isPrismaUniqueConstraintError(error)) {
      throw error;
    }

    const existing = await tx.notification.findUnique({
      where: {
        tenantId_deduplicationKey: {
          tenantId: input.tenantId,
          deduplicationKey: input.deduplicationKey,
        },
      },
      select: { id: true },
    });

    if (existing) {
      console.info(`${NOTIFICATION_LOG_PREFIX} deduplicated`, {
        tenantId: input.tenantId,
        type: input.type,
        deduplicationKey: input.deduplicationKey,
      });
      return { kind: "DEDUPLICATED", notificationId: existing.id };
    }

    throw error;
  }
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}
