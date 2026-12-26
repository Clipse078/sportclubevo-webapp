import {test,vi,expect,beforeEach} from "vitest";

const m=vi.hoisted(()=>({
  club:vi.fn(),teams:vi.fn(),people:vi.fn(),account:vi.fn(),admin:vi.fn(),workspace:vi.fn(),resolve:vi.fn(),
  role:vi.fn(),read:vi.fn(),write:vi.fn()
}));
vi.mock("server-only",()=>({}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("denied")},redirect:()=>{throw Error("redirect")}}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  team:{findMany:m.teams},person:{findMany:m.people},user:{findFirst:m.account},tenant:{findUnique:m.club},
  userRole:{findFirst:m.role},$queryRaw:m.read,$executeRaw:m.write
}}));
vi.mock("@/lib/tenants/active-tenant",()=>({requireActiveTenantId:async()=>"club"}));
vi.mock("@/lib/permissions/require-any-permission",()=>({requireAnyPermission:m.admin}));
vi.mock("@/lib/permissions/tenant-administration",()=>({TENANT_ADMINISTRATION_PERMISSIONS:["manage"]}));
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:m.resolve}));
vi.mock("@/lib/permissions/vereinsleitung-workspace-access",()=>({userHasVereinsleitungWorkspaceAccess:m.workspace}));
vi.mock("@/lib/nav/vereinsleitung-access",()=>({VEREINSLEITUNG_DEMO_PERMISSIONS:["management"]}));
vi.mock("@/lib/permissions/permissions",()=>({PERMISSIONS:{USERS_MANAGE_MEMBERSHIPS:"manage",TEAMS_VIEW:"teams",PEOPLE_VIEW:"people"}}));
import {requestOptions} from "./material-options";
import {inventoryContext, operationTime} from "./access";
import {findHolders,saveInventory} from "./inventory-actions";

const save=()=>saveInventory("club","a","item",0,new FormData());
beforeEach(()=>{
  vi.resetAllMocks();
  m.club.mockResolvedValue({timezone:"Europe/Zurich"});
  m.admin.mockResolvedValue({user:{id:"a"}});
  m.account.mockResolvedValue({id:"a"});
  m.workspace.mockResolvedValue(true);
  m.resolve.mockResolvedValue({kind:"granted"});
  m.role.mockResolvedValue({id:"role"});
});
test("a club's deadlines and movement history agree across midnight, DST and invalid zones",async()=>{
  vi.useFakeTimers();
  try{
    const now=new Date("2026-12-25T23:30:00Z");
    vi.setSystemTime(now);
    const ctx=await inventoryContext();
    expect(ctx).toMatchObject({today:"2026-12-26",zone:"Europe/Zurich"});
    const clock=operationTime(ctx.zone);
    expect(clock.format(now)).toContain("00:30:00");
    expect(clock.format(new Date("2026-10-25T00:10:00Z"))).not.toBe(clock.format(new Date("2026-10-25T01:10:00Z")));
    m.club.mockResolvedValueOnce({timezone:"not-a-zone"});
    expect(await inventoryContext("forms")).toMatchObject({today:"2026-12-25",zone:"UTC"});
  }finally{vi.useRealTimers()}
});
test("effective identity and active tenant membership precede stock reads",async()=>{
  for(const user of [{id:"a",effectiveUserId:"x"},{id:"a",isImpersonating:true}]){
    m.admin.mockResolvedValueOnce({user});
    await expect(save()).rejects.toThrow("denied");
  }
  m.account.mockResolvedValueOnce(null);
  await expect(save()).rejects.toThrow("denied");
  expect(m.account).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({
    id:"a",isActive:true,tenantMemberships:{some:{tenantId:"club",isActive:true,tenant:{status:"ACTIVE"}}}
  })}));
  const where = m.account.mock.calls[0][0].where;
  expect(where.userPermissionOverrides.none).toMatchObject({
    tenantId:"club",effect:"DENY",permission:{scope:"TENANT",grantableByAdmin:true,key:{in:["manage"]}}
  });
  expect(where.userRoles.some.scopeMode).toBeNull();
  expect(m.workspace).not.toHaveBeenCalled();
  expect(m.read).not.toHaveBeenCalled();
});
test("neither inventory action nor form-linked issue may bypass either layout gate",async()=>{
  for(const permitted of [false,true]){
    m.workspace.mockResolvedValue(permitted);
    m.resolve.mockImplementation(async ([key])=>({kind:key==="management"?"forbidden":"granted"}));
    await expect(save()).rejects.toThrow("denied");
    expect(m.workspace).toHaveBeenCalledWith("a","club");
    expect(await inventoryContext("forms")).toMatchObject({people:true,teams:false});
  }
  expect(m.resolve).toHaveBeenCalledWith(["management"],"club");
  expect(m.read).not.toHaveBeenCalled();
  expect(m.write).not.toHaveBeenCalled();
});
test("team assignment additionally needs a current tenant-wide team grant",async()=>{
  expect(await inventoryContext()).toMatchObject({people:true,teams:true});
  m.role.mockResolvedValue(null);
  expect(await inventoryContext("forms")).toMatchObject({people:false,teams:false});
  m.role.mockResolvedValue({id:"active"});
  m.resolve.mockImplementation(async ([key])=>({kind:key==="teams"?"forbidden":"granted"}));
  expect(await inventoryContext()).toMatchObject({people:true,teams:false});
});

test("borrower lookup requires material workspace and active people access before and after search",async()=>{
  const find=()=>findHolders("club","a","Test");
  m.workspace.mockResolvedValueOnce(false);
  await expect(find()).rejects.toThrow("denied");
  m.role.mockResolvedValue(null);
  expect(await find()).toEqual([]);
  expect(m.people).not.toHaveBeenCalled();
  m.role.mockResolvedValue({id:"role"});
  m.people.mockResolvedValueOnce([{id:"p",firstName:"Test",lastName:"Person"}]);
  m.workspace.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(find()).rejects.toThrow("denied");
  expect(m.people.mock.calls[0][0]).toMatchObject({where:{tenantId:"club",isActive:true},take:15});
});

test("material picker binds the current actor and club, then checks the live grant again",async()=>{
  const load=()=>requestOptions("club","a");
  expect(await requestOptions("other","a")).toBeNull();
  expect(await requestOptions("club","b")).toBeNull();
  m.workspace.mockResolvedValueOnce(false);
  expect(await load()).toBeNull();
  expect(m.read).not.toHaveBeenCalled();
  expect(m.teams).not.toHaveBeenCalled();
  m.read.mockResolvedValue([
    {id:"x",title:"Ball",location:"Nord",free:4,held:2,note:"private"},
    {id:"broken",title:"Defekt",location:"West",free:-1}
  ]);
  m.teams.mockResolvedValue([{id:"team",name:"Test",privateNotes:"private"}]);
  m.workspace.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  expect(await load()).toBeNull();
  expect(m.read).toHaveBeenCalledTimes(1);
  expect(await load()).toEqual({articles:[{id:"x",name:"Ball · Nord",free:4}],teams:[{id:"team",name:"Test"}]});
  expect(m.teams).toHaveBeenCalledWith(expect.objectContaining({
    where:{tenantId:"club",isActive:true},select:{id:true,name:true}
  }));
  const [query,...args]=m.read.mock.calls[0];
  expect(query.join(" ")).toContain("kind='stock'");
  expect(args).toContain("club");
  expect(m.write).not.toHaveBeenCalled();
});
