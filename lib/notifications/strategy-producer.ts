import type { Prisma } from "@prisma/client";
import type { AssignmentRecipient } from "./assignment-access";
import { loadEffectivePreferencesForUsers } from "./preference-service";
import { createNotificationIdempotent } from "./notification-service";

type StrategyAssignment = {
  tenantId: string;
  strategyId: string;
  actorUserId: string;
  previousPersonId: string | null;
  personId: string | null;
  eventId: string;
};

/** Runs with the strategy's audit + business write. Resolve only a stable
 * person/account link: email snapshots and submitted user IDs do not notify. */
export async function notifyStrategyOwner(tx: Prisma.TransactionClient, event: StrategyAssignment, recipient: AssignmentRecipient | null) {
  const { tenantId, strategyId, actorUserId, previousPersonId, personId, eventId } = event;
  if (!recipient || recipient.tenantId !== tenantId || recipient.personId !== personId ||
      recipient.actor.tenantId !== tenantId || recipient.actor.userId !== recipient.userId ||
      !personId || previousPersonId === personId ||
      ![tenantId, strategyId, actorUserId, personId, eventId].every(id => id?.trim())) return null;
  const strategy = await tx.clubStrategy.findFirst({
    where: { tenantId, id: strategyId, responsiblePersonId: personId },
    select: { id: true },
  });
  if (!strategy) return null;
  const person = await tx.person.findFirst({
    where: {
      tenantId, id: personId, isActive: true,
      user: { is: { isActive: true, tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } } } },
    },
    select: { userId: true },
  });
  const userId = person?.userId;
  if (!userId || userId === actorUserId || userId !== recipient.userId) return null;

  const type = "STRATEGY_ASSIGNED";
  const prefs = await loadEffectivePreferencesForUsers(tx, tenantId, [userId], type);
  if (!prefs.get(userId)?.inAppEnabled) return null;
  return createNotificationIdempotent(tx, {
    tenantId, recipientUserId: userId, type, entityType: "STRATEGY", entityId: strategyId, assignmentStrategyId: strategyId,
    title: "Strategie zugewiesen", body: "Du bist neu für eine Strategie verantwortlich.",
    href: "/vereinsleitung/club-entwicklung?strategyId=" + encodeURIComponent(strategyId),
    deduplicationKey: JSON.stringify(["strategy-assigned", tenantId, strategyId, userId, eventId]),
    preferences: { inAppEnabled: true, emailEnabled: false, pushEnabled: false },
  });
}
