import { beforeEach, expect, it, vi } from "vitest";
import { assignGoalStrategy } from "../assign-goal-strategy";
const m = vi.hoisted(() => ({
  session:vi.fn(), actor:vi.fn(), access:vi.fn(), manage:vi.fn(),
  add:vi.fn(), remove:vi.fn(), invalidate:vi.fn(),
}));
vi.mock("next/cache",()=>({revalidatePath:m.invalidate}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:m.session}));
vi.mock("@/lib/visibility/get-actor-context",()=>({getActorContext:m.actor}));
vi.mock("@/lib/visibility/visibility-guards",()=>({requireTargetAccess:m.access}));
vi.mock("@/lib/club-development/club-strategy-service",()=>({
  canManageClubStrategy:m.manage, addClubStrategyFocusTarget:m.add, removeClubStrategyFocusTarget:m.remove,
}));
beforeEach(()=>{
  vi.resetAllMocks();
  m.session.mockResolvedValue({user:{id:"user",activeTenantId:"club"}});
  m.actor.mockResolvedValue({tenantId:"club"});
  m.manage.mockReturnValue(true);
  m.access.mockResolvedValue({ok:true});
});
it.each(["no session","impersonation","different tenant","read only","hidden goal","empty strategy"])("blocks %s",async kind=>{
  if(kind==="no session")m.session.mockResolvedValue(null);
  if(kind==="impersonation")m.session.mockResolvedValue({user:{id:"user",activeTenantId:"club",isImpersonating:true}});
  if(kind==="different tenant")m.actor.mockResolvedValue({tenantId:"other"});
  if(kind==="read only")m.manage.mockReturnValue(false);
  if(kind==="hidden goal")m.access.mockResolvedValue({ok:false});
  for(const link of [true,false]) expect(await assignGoalStrategy("goal",kind==="empty strategy"?"":"strategy",link)).toBe(false);
  expect(m.add).not.toHaveBeenCalled();
  expect(m.remove).not.toHaveBeenCalled();
  expect(m.invalidate).not.toHaveBeenCalled();
});
it.each([true,false])("checks write access before changing exactly one link (%s)",async link=>{
  expect(await assignGoalStrategy("goal","strategy",link)).toBe(true);
  expect(m.access).toHaveBeenCalledWith({actor:{tenantId:"club"},id:"goal",access:"write"});
  expect(link?m.add:m.remove).toHaveBeenCalledExactlyOnceWith({tenantId:"club"},"user","goal","strategy");
  expect(link?m.remove:m.add).not.toHaveBeenCalled();
  expect(m.invalidate).toHaveBeenCalledWith("/vereinsleitung/club-entwicklung");
});
it("handles a strategy rejected by the tenant-scoped service",async()=>{
  m.add.mockRejectedValue(new Error("STRATEGY_NOT_FOUND"));
  expect(await assignGoalStrategy("goal","strategy",true)).toBe(false);
  expect(m.invalidate).not.toHaveBeenCalled();
});
