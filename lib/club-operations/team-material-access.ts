import "server-only";
import { prisma } from "@/lib/db/prisma";
import { currentOperationAuthority } from "./mutation-authority";

type ActorSession = { id?: string; effectiveUserId?: string; actorUserId?: string; isImpersonating?: boolean };
type CockpitScope = { viewerId: string; tenantId: string; timezone?: string | null };

export function resolveTeamMaterialActor(user: ActorSession | null | undefined, scope: CockpitScope) {
  if (!user?.id || user.id !== scope.viewerId || user.isImpersonating ||
      (user.actorUserId && user.actorUserId !== user.id) ||
      (user.effectiveUserId && user.effectiveUserId !== user.id)) return null;
  let today = new Date().toISOString().slice(0, 10);
  try {
    today = new Intl.DateTimeFormat("sv-SE", { timeZone: scope.timezone || "UTC" }).format(new Date());
  } catch { /* malformed tenant timezone: same UTC fallback as inventory context */ }
  return { tenantId: scope.tenantId, userId: user.id, today };
}

/** Layout hint only. The dedicated page repeats live authority in the reader. */
export function canShowTeamMaterial(actor: { tenantId: string; userId: string }) {
  return currentOperationAuthority(prisma, actor.tenantId, actor.userId, { material: true, teams: true });
}
