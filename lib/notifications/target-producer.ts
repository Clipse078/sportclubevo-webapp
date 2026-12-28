import type { Prisma } from "@prisma/client";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";
import { resolveTargetAssignment } from "./target-assignment";
import { loadEffectivePreferencesForUsers } from "./preference-service";
import { createNotificationIdempotent } from "./notification-service";

export async function notifyTargetOwner(
  tx: Prisma.TransactionClient,
  change: Parameters<typeof resolveTargetAssignment>[1],
) {
  const item = await resolveTargetAssignment(tx, change, async ({ tenantId, targetId, userId }) => {
    const actor = await getActorContext({ id: userId, roleKeys: [], permissionKeys: [] }, tenantId);
    if (actor.userId !== userId || actor.tenantId !== tenantId) return false;
    return (await requireTargetAccess({ actor, id: targetId, access: "read" })).ok;
  });
  if (!item) return null;

  const type = "TARGET_ASSIGNED";
  const prefs = await loadEffectivePreferencesForUsers(tx, item.tenantId, [item.recipientUserId], type);
  if (!prefs.get(item.recipientUserId)?.inAppEnabled) return null;

  return createNotificationIdempotent(tx, {
    ...item, type,
    preferences: { inAppEnabled: true, emailEnabled: false, pushEnabled: false },
  });
}
