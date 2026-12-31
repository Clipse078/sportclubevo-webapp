import type { Prisma } from "@prisma/client";
import { assignmentTargetVisibilityWhere, type AssignmentRecipient } from "./assignment-access";
export { prepareAssignmentRecipient } from "./assignment-access";
import { resolveTargetAssignment } from "./target-assignment";
import { loadEffectivePreferencesForUsers } from "./preference-service";
import { createNotificationIdempotent } from "./notification-service";

export async function notifyTargetOwner(
  tx: Prisma.TransactionClient,
  change: Parameters<typeof resolveTargetAssignment>[1],
  recipient: AssignmentRecipient | null,
) {
  if (!recipient || recipient.tenantId !== change.tenantId || recipient.personId !== change.personId ||
      recipient.actor.tenantId !== change.tenantId || recipient.actor.userId !== recipient.userId) return null;
  const item = await resolveTargetAssignment(tx, change,
    async ({ userId }) => userId === recipient.userId, assignmentTargetVisibilityWhere(recipient.actor));
  if (!item) return null;

  const type = "TARGET_ASSIGNED";
  const prefs = await loadEffectivePreferencesForUsers(tx, item.tenantId, [item.recipientUserId], type);
  if (!prefs.get(item.recipientUserId)?.inAppEnabled) return null;

  return createNotificationIdempotent(tx, {
    ...item, type,
    preferences: { inAppEnabled: true, emailEnabled: false, pushEnabled: false },
  });
}
