import { prisma } from "@/lib/db/prisma";
import { findSponsorReminderRecipients } from "./sponsor-reminder-recipients";
import {
  planSponsorContractReminders,
  sponsorReminderCalendarDate,
} from "./sponsor-contract-reminder-schedule";

export const SPONSOR_CONTRACT_EXPIRY = "SPONSOR_CONTRACT_EXPIRY";

export function sponsorReminderKey(
  contractId: string, endDate: string, monthsBefore: number, userId: string,
) {
  return [SPONSOR_CONTRACT_EXPIRY, contractId, endDate, monthsBefore, userId].join(":");
}

/** Email may be retried long after the original in-app notification was created. */
export async function isSponsorReminderEmailCurrent(notification: {
  tenantId: string;
  entityId: string | null;
  recipientUserId: string;
  deduplicationKey: string;
}) {
  if (!notification.entityId) return false;
  const today = sponsorReminderCalendarDate(new Date());
  const contract = await prisma.sponsorContract.findFirst({
    where: {
      id: notification.entityId,
      tenantId: notification.tenantId,
      status: "ACTIVE",
      endDate: { gt: new Date(today) },
    },
    select: {
      id: true, endDate: true, reminderMonthsBefore: true, remindersEligibleFrom: true,
      reminderPersonIds: true, tenant: { select: { key: true } },
    },
  });
  if (!contract?.endDate || !contract.remindersEligibleFrom) return false;
  const endDate = contract.endDate.toISOString().slice(0, 10);
  const current = planSponsorContractReminders({
    endDate: contract.endDate,
    monthsBefore: contract.reminderMonthsBefore,
    firstEligibleDate: contract.remindersEligibleFrom.toISOString().slice(0, 10),
  }).some(({ dueDate, monthsBefore }) =>
    dueDate <= today && notification.deduplicationKey === sponsorReminderKey(
      contract.id, endDate, monthsBefore, notification.recipientUserId,
    ),
  );
  if (!current) return false;

  const recipients = await findSponsorReminderRecipients(prisma, {
    tenantId: notification.tenantId, tenantKey: contract.tenant.key,
  }, { personIds: contract.reminderPersonIds });
  return recipients.some(({ userId }) => userId === notification.recipientUserId);
}
