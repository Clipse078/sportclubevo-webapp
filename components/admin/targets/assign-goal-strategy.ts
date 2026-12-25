"use server";

import { revalidatePath } from "next/cache";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";
import {
  addClubStrategyFocusTarget, removeClubStrategyFocusTarget, canManageClubStrategy,
} from "@/lib/club-development/club-strategy-service";

export async function assignGoalStrategy(goalId: string, strategyId: string, link: boolean) {
  if (typeof link !== "boolean" || ![goalId, strategyId].every(
    id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id)
  )) return false;
  const session = await getRequestAuthSession();
  const user = session?.user;
  if (!user?.id || !user.activeTenantId || user.isImpersonating) return false;
  const actor = await getActorContext(user, user.activeTenantId);
  if (actor.tenantId !== user.activeTenantId || !canManageClubStrategy(actor)) return false;
  const access = await requireTargetAccess({ actor, id: goalId, access: "write" });
  if (!access.ok) return false;
  try {
    const update = link ? addClubStrategyFocusTarget : removeClubStrategyFocusTarget;
    await update(actor, user.id, goalId, strategyId);
  } catch {
    return false;
  }
  revalidatePath("/vereinsleitung/club-entwicklung");
  revalidatePath("/vereinsleitung/targets/" + goalId);
  revalidatePath("/vereinsleitung/strategie-und-ziele");
  return true;
}
