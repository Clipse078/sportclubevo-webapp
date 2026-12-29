import type { Prisma } from "@prisma/client";

type Assignment = {
  tenantId: string;
  targetId: string;
  actorUserId: string;
  previousPersonId: string | null;
  personId: string | null;
  /** Immutable ID of the committed assignment change, reused for retries. */
  eventId: string;
};

type RecipientScope = { tenantId: string; targetId: string; userId: string };

/** Resolve from stored ownership, never from the sender's role or a submitted user ID.
 * The caller must check the recipient's current workspace and target access.
 * This step has no delivery side effects. */
export async function resolveTargetAssignment(
  tx: Pick<Prisma.TransactionClient, "target">,
  event: Assignment,
  canRead: (scope: RecipientScope) => Promise<boolean>,
  visibility?: Prisma.TargetWhereInput,
) {
  const { tenantId, targetId, actorUserId, previousPersonId, personId, eventId } = event;
  if (!personId || previousPersonId === personId ||
      ![tenantId, targetId, actorUserId, personId, eventId].every(id => id?.trim())) return null;

  const row = await tx.target.findFirst({
    where: {
      tenantId, id: targetId, responsiblePersonId: personId,
      ...(visibility ? { AND: [visibility] } : {}),
      responsiblePerson: {
        is: {
          tenantId, id: personId, isActive: true,
          user: { is: { isActive: true, tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } } } },
        },
      },
    },
    select: { responsiblePerson: { select: { userId: true } } },
  });
  const userId = row?.responsiblePerson?.userId;
  if (!userId || userId === actorUserId || !(await canRead({ tenantId, targetId, userId }))) return null;

  return {
    tenantId, recipientUserId: userId,
    entityType: "TARGET" as const, entityId: targetId, assignmentTargetId: targetId,
    href: `/vereinsleitung/targets/${encodeURIComponent(targetId)}`,
    title: "Ziel zugewiesen",
    body: "Du bist neu für ein Ziel verantwortlich.",
    deduplicationKey: JSON.stringify(["target-assigned", tenantId, targetId, userId, eventId]),
  };
}
