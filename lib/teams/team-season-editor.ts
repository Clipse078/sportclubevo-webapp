import type { Session } from "next-auth";

export function seasonEditor(user: Session["user"]) {
  const { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId } = user;
  if (!userId || !tenantId || !membershipId || user.isImpersonating ||
      (user.actorUserId && user.actorUserId !== userId) ||
      (user.effectiveUserId && user.effectiveUserId !== userId)) return null;
  return { userId, tenantId, membershipId };
}

