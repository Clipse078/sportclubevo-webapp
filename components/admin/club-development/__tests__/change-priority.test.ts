import { beforeEach, expect, it, vi } from "vitest";
import { changePriority } from "../change-priority";
const m = vi.hoisted(() => ({
  session:vi.fn(), actor:vi.fn(), access:vi.fn(), manage:vi.fn(),
  task:vi.fn(), audit:vi.fn(), add:vi.fn(), remove:vi.fn(), invalidate:vi.fn(),
}));
vi.mock("next/cache",()=>({revalidatePath:m.invalidate}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:m.session}));
vi.mock("@/lib/visibility/get-actor-context",()=>({getActorContext:m.actor}));
vi.mock("@/lib/visibility/visibility-guards",()=>({requireTargetAccess:m.access}));
vi.mock("@/lib/club-development/club-strategy-service",()=>({
  canManageClubStrategy:m.manage, addClubStrategyFocusTarget:m.add, removeClubStrategyFocusTarget:m.remove,
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:(fn:(tx:{target:{updateMany:typeof m.add};clubStrategy:{updateMany:typeof m.remove}})=>unknown)=>fn({
 target:{updateMany:m.add},clubStrategy:{updateMany:m.remove}
})}}));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:m.audit}));
vi.mock("@/app/(admin)/dashboard/aufgaben/actions",()=>({updateAufgabePriorityAction:m.task}));
beforeEach(()=>{
 vi.resetAllMocks();
 m.session.mockResolvedValue({user:{id:"user",activeTenantId:"club"}});
 m.actor.mockResolvedValue({tenantId:"club"});
 m.manage.mockReturnValue(true);
 m.access.mockResolvedValue({ok:true});
});
it.each(["Target","ClubStrategy"] as const)("changes just the matching tenant and current priority for %s",async kind=>{
 const update=kind==="Target"?m.add:m.remove;
 update.mockResolvedValue({count:1});
 expect(await changePriority(kind,"item","NORMAL","HIGH")).toBe(true);
 expect(update).toHaveBeenCalledWith({where:{tenantId:"club",id:"item",priority:"NORMAL"},data:{priority:"HIGH"}});
 expect(m.audit).toHaveBeenCalledOnce();
});
it("denies stale updates, invalid priorities, impersonation and scope violations",async()=>{
 const save=()=>changePriority("Target","item","NORMAL","LOW");
 m.add.mockResolvedValue({count:0});
 expect(await save()).toBe(false);
 m.actor.mockResolvedValueOnce({tenantId:"other"});
 expect(await save()).toBe(false);
 m.access.mockResolvedValueOnce({ok:false});
 expect(await save()).toBe(false);
 m.session.mockResolvedValueOnce({user:{id:"u",activeTenantId:"club",isImpersonating:true}});
 expect(await save()).toBe(false);
 expect(await changePriority("Target","item","NORMAL","bad" as never)).toBe(false);
 expect(m.add).toHaveBeenCalledOnce();
 expect(m.audit).not.toHaveBeenCalled();
});
it("delegates to the task permission gate and propagates failure",async()=>{
 m.task.mockResolvedValue({ok:false});
 expect(await changePriority("Task","item","LOW","URGENT")).toBe(false);
 expect(m.task.mock.calls[0][0].get("priority")).toBe("URGENT");
});
