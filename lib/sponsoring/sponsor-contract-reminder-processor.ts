import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { createNotificationIdempotent } from "@/lib/notifications/notification-service";
import { loadEffectivePreferencesForUsers } from "@/lib/notifications/preference-service";
import { findSponsorReminderRecipients } from "./sponsor-reminder-recipients";
import {
  planSponsorContractReminders,
  sponsorReminderCalendarDate,
} from "./sponsor-contract-reminder-schedule";

import {
  SPONSOR_CONTRACT_EXPIRY as TYPE,
  sponsorReminderKey,
} from "./sponsor-reminder-email-eligibility";
const BATCH_SIZE = 100;

export async function processSponsorContractReminders(now = new Date()) {
  const today = sponsorReminderCalendarDate(now);
  const where = {
    status: "ACTIVE" as const,
    endDate: { gt: new Date(today) },
    remindersEligibleFrom: { lte: new Date(today) },
    NOT: { reminderMonthsBefore: { isEmpty: true } },
  };
  let afterId: string | undefined;
  let queued = 0;
  do {
    const batch = await prisma.sponsorContract.findMany({
      where: { ...where, ...(afterId ? { id: { gt: afterId } } : {}) },
      select: { id: true },
      orderBy: { id: "asc" },
      take: BATCH_SIZE,
    });
    for (const { id } of batch) {
      queued += await queueContractReminders(id, today, where);
    }
    afterId = batch.length === BATCH_SIZE ? batch.at(-1)?.id : undefined;
  } while (afterId);
  return { queued };
}

async function queueContractReminders(
  id: string,
  today: string,
  where: Prisma.SponsorContractWhereInput,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "SponsorContract" WHERE id = ${id} FOR UPDATE`;
    const contract = await tx.sponsorContract.findFirst({
      where: { id, ...where },
      select: {
        tenantId: true,
        tenant: { select: { key: true } },
        sponsorOrganisationId: true,
        endDate: true,
        remindersEligibleFrom: true,
        reminderMonthsBefore: true,
        reminderPersonIds: true,
      },
    });
    if (!contract?.endDate || !contract.remindersEligibleFrom) return 0;

    const due = planSponsorContractReminders({
      endDate: contract.endDate,
      monthsBefore: contract.reminderMonthsBefore,
      firstEligibleDate: contract.remindersEligibleFrom.toISOString().slice(0, 10),
    }).filter((reminder) => reminder.dueDate <= today);
    if (!due.length) return 0;

    const recipients = await findSponsorReminderRecipients(tx, {
      tenantId: contract.tenantId, tenantKey: contract.tenant.key,
    }, { personIds: contract.reminderPersonIds });
    if (!recipients.length) return 0;

    const preferences = await loadEffectivePreferencesForUsers(
      tx, contract.tenantId, recipients.map(({ userId }) => userId), TYPE,
    );
    const endDate = contract.endDate.toISOString().slice(0, 10);
    const jobs = due.flatMap(({ monthsBefore }) => recipients.map(({ userId }) => ({
      userId,
      key: sponsorReminderKey(id, endDate, monthsBefore, userId),
    })));
    const existing = new Set((await tx.notification.findMany({
      where: { tenantId: contract.tenantId, deduplicationKey: { in: jobs.map(({ key }) => key) } },
      select: { deduplicationKey: true },
    })).map(({ deduplicationKey }) => deduplicationKey));

    let queued = 0;
    for (const { userId, key } of jobs) {
      if (existing.has(key)) continue;
      const channels = preferences.get(userId);
      if (!channels) continue;
      const result = await createNotificationIdempotent(tx, {
        tenantId: contract.tenantId,
        recipientUserId: userId,
        type: TYPE,
        title: "Sponsoringvertrag läuft aus",
        body: "Prüfe die Vertragslaufzeit und die nächsten Schritte im Sponsoring.",
        href: `/dashboard/sponsoring/${encodeURIComponent(contract.sponsorOrganisationId)}#sponsor-contract-${encodeURIComponent(id)}`,
        entityId: id,
        deduplicationKey: key,
        preferences: channels,
      });
      if (result?.kind === "CREATED") queued += 1;
    }
    return queued;
  }, { timeout: 30_000 });
}
