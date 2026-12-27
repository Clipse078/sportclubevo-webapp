import {vi,expect,beforeEach,test} from "vitest";
const mock=vi.hoisted(()=>({
  actor:vi.fn(),permissions:vi.fn(),account:vi.fn(),tenant:vi.fn(),refresh:vi.fn(),
  tx:vi.fn(),unit:vi.fn(),person:vi.fn(),search:vi.fn(),list:vi.fn(),
  read:vi.fn(),insert:vi.fn(),update:vi.fn(),audit:vi.fn()
}));
vi.mock("server-only",()=>({}));
vi.mock("next/cache",()=>({revalidatePath:mock.refresh}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("denied")}}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:mock.actor}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:mock.permissions}));
vi.mock("@/lib/tenants/active-tenant",()=>({requireActiveTenantId:mock.tenant}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  user:{findFirst:mock.account},orgUnit:{findFirst:mock.unit},person:{findMany:mock.search},
  personAssignment:{findMany:mock.list},$transaction:mock.tx
}}));
import { searchStaff,saveStaff,unitStaff,setStaffStatus } from "./staff-actions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { activeRootedOrgUnitWhere } from "./active-unit-tree";
const scope={tenantId:"t",actor:"manager",unitId:"u"};
const permissions=[PERMISSIONS.ORG_MANAGE,PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.PEOPLE_MANAGE];
const form=(values:Record<string,string>={person:"p",function:"TRAINER"})=>{
  const data=new FormData();
  Object.entries(values).forEach(([k,v])=>data.set(k,v));
  return data;
};
beforeEach(()=>{
  vi.resetAllMocks();
  mock.tenant.mockResolvedValue("t");
  mock.actor.mockResolvedValue({user:{id:"manager"}});
  mock.permissions.mockResolvedValue({tenant:permissions});
  mock.account.mockResolvedValue({id:"manager"});
  mock.unit.mockResolvedValue({id:"u"});
  mock.person.mockResolvedValue({id:"p"});
  mock.insert.mockResolvedValue({id:"a"});
  mock.search.mockResolvedValue([]);
  mock.list.mockResolvedValue([]);
  mock.tx.mockImplementation(fn=>fn({
    user:{findFirst:mock.account},person:{findFirst:mock.person},orgUnit:{findFirst:mock.unit},
    personAssignment:{findFirst:mock.read,create:mock.insert,updateMany:mock.update},auditLog:{create:mock.audit}
  }));
});

test("binding and current tenant-wide permissions are checked before reads and writes",async()=>{
  const deny=async(ctx=scope)=>{
    expect(await unitStaff(ctx)).toBeNull();
    expect(await searchStaff(ctx,"Test")).toEqual([]);
    expect(await saveStaff(ctx,form())).toContain("Zugriff");
  };
  await deny({...scope,tenantId:"other"});
  await deny({...scope,actor:"other"});
  mock.actor.mockResolvedValue({user:{id:"manager",isImpersonating:true}});
  await deny();
  mock.actor.mockResolvedValue({user:{id:"manager"}});
  for(const key of permissions){
    mock.permissions.mockResolvedValue({tenant:permissions.filter(v=>v!==key)});
    await deny();
  }
  mock.permissions.mockResolvedValue({tenant:permissions});
  mock.account.mockResolvedValue(null);
  await deny();
  expect(mock.account.mock.calls[0][0].where).toMatchObject({isActive:true,tenantMemberships:{some:{tenantId:"t",isActive:true}}});
  expect(mock.list).not.toHaveBeenCalled();
  expect(mock.search).not.toHaveBeenCalled();
  expect(mock.tx).not.toHaveBeenCalled();
});
test("lookup and list remain scoped, active, limited and free of contacts",async()=>{
  await unitStaff(scope);
  expect(mock.list.mock.calls[0][0].where).toMatchObject({tenantId:"t",orgUnitId:"u",status:"ACTIVE",teamId:null,seasonId:null,
    person:{tenantId:"t",isActive:true},orgUnit:{tenantId:"t",status:"ACTIVE",archivedAt:null}});
  for(const query of ["x","%%","__","a".repeat(61)])await searchStaff(scope,query);
  expect(mock.search).not.toHaveBeenCalled();
  await searchStaff(scope,"Test");
  expect(mock.search.mock.calls[0][0]).toMatchObject({where:{tenantId:"t",isActive:true},take:15});
  expect(mock.search.mock.calls[0][0].select).toEqual({firstName:true,lastName:true,id:true});
});
test("non-authorising function creation is scoped, audited atomically and duplicate-safe",async()=>{
  expect(await saveStaff(scope,form({person:"p",function:"ORG_MANAGE"}))).toBeTruthy();
  mock.unit.mockResolvedValueOnce(null);
  expect(await saveStaff(scope,form())).toBeTruthy();
  mock.person.mockResolvedValueOnce(null);
  expect(await saveStaff(scope,form())).toBeTruthy();
  mock.read.mockResolvedValueOnce({id:"a"});
  expect(await saveStaff(scope,form())).toBeTruthy();
  expect(mock.insert).not.toHaveBeenCalled();
  expect(await saveStaff(scope,form())).toBe("");
  expect(mock.tx.mock.calls[0][1]).toEqual({isolationLevel:"Serializable"});
  expect(mock.insert.mock.calls[0][0].data).toEqual({
    tenantId:"t",orgUnitId:"u",personId:"p",status:"ACTIVE",functionKey:"TRAINER",teamId:null,seasonId:null
  });
  expect(mock.audit.mock.calls[0][0].data).toMatchObject({actorUserId:"manager",entityId:"a",tenantId:"t"});
});
test("stale or reassigned staff edits fail before any grant, insert or audit",async()=>{
  const updatedAt=new Date("2026-12-20T00:00:00Z");
  const change={assignment:"a",version:updatedAt.toISOString(),function:"ANDERE",custom:"Testleitung"};
  const old={personId:"p",functionKey:"TRAINER",updatedAt};
  expect(await saveStaff(scope,form({...change,person:"other"}))).toBeTruthy();
  mock.read.mockResolvedValueOnce(old);
  expect(await saveStaff(scope,form({...change,version:"stale"}))).toBeTruthy();
  expect(mock.update).not.toHaveBeenCalled();
  mock.read.mockResolvedValueOnce(old);
  mock.update.mockResolvedValueOnce({count:0});
  expect(await saveStaff(scope,form(change))).toBeTruthy();
  expect(mock.audit).not.toHaveBeenCalled();
  mock.read.mockResolvedValueOnce(old);
  mock.update.mockResolvedValueOnce({count:1});
  expect(await saveStaff(scope,form(change))).toBe("");
  expect(mock.update.mock.calls[1][0]).toMatchObject({where:{id:"a",personId:"p",updatedAt,tenantId:"t",orgUnitId:"u",teamId:null,seasonId:null},
    data:{functionKey:"ANDERE:Testleitung"}});
  expect(mock.insert).not.toHaveBeenCalled();
  expect(mock.audit).toHaveBeenCalledTimes(1);
});

test("only the exact active unit and assignment version can be ended, with an atomic minimal audit",async()=>{
  const date=new Date("2026-12-25T18:00:00Z");
  const row={personId:"p",functionKey:"TRAINER",updatedAt:date};
  const end=()=>setStaffStatus(scope,"link",date.toISOString(),"end");
  mock.read.mockResolvedValueOnce(null);
  expect(await end()).toBeTruthy();
  mock.read.mockResolvedValueOnce(row);
  expect(await setStaffStatus(scope,"link","stale","end")).toBeTruthy();
  expect(mock.update).not.toHaveBeenCalled();
  mock.read.mockResolvedValueOnce(row);
  mock.update.mockResolvedValueOnce({count:0});
  expect(await end()).toBeTruthy();
  expect(mock.audit).not.toHaveBeenCalled();
  mock.read.mockResolvedValueOnce(row);
  mock.update.mockResolvedValueOnce({count:1});
  expect(await end()).toBe("");
  expect(mock.update.mock.calls[1][0]).toEqual({where:{
    id:"link",tenantId:"t",orgUnitId:"u",status:"ACTIVE",teamId:null,seasonId:null,
    orgUnit:{id:"u",...activeRootedOrgUnitWhere("t")},person:{tenantId:"t",isActive:true},
    ...row},data:{status:"INACTIVE"}});
  expect(mock.audit.mock.calls[0][0].data).toEqual({tenantId:"t",actorUserId:"manager",moduleKey:"org",
    entityType:"PersonAssignment",entityId:"link",action:"org.function.end",metadataJson:{orgUnitId:"u"}});
});
test("restore refuses duplicates, impersonation and cross-unit records",async()=>{
  const updatedAt=new Date("2026-12-25T18:00:00Z");
  const row={personId:"p",functionKey:"TRAINER",updatedAt};
  const restore=()=>setStaffStatus(scope,"link",updatedAt.toISOString(),"restore");
  mock.actor.mockResolvedValueOnce({user:{id:"manager",isImpersonating:true}});
  expect(await restore()).toContain("Zugriff");
  expect(await setStaffStatus({...scope,tenantId:"foreign"},"link",updatedAt.toISOString(),"restore")).toContain("Zugriff");
  expect(mock.tx).not.toHaveBeenCalled();
  mock.read.mockResolvedValueOnce(row).mockResolvedValueOnce({id:"existing"});
  expect(await restore()).toBeTruthy();
  expect(mock.update).not.toHaveBeenCalled();
  mock.read.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
  mock.update.mockResolvedValueOnce({count:1});
  expect(await restore()).toBe("");
  expect(mock.update.mock.calls[0][0]).toMatchObject({where:{tenantId:"t",orgUnitId:"u",status:"INACTIVE"},data:{status:"ACTIVE"}});
  expect(mock.audit.mock.calls[0][0].data.action).toBe("org.function.restore");
  await unitStaff(scope,true);
  expect(mock.list.mock.calls[0][0].where).toMatchObject({status:"INACTIVE",teamId:null,seasonId:null});
});

test("staff lookup rechecks active unit and live grant after looking up names",async()=>{
  mock.search.mockResolvedValue([{id:"p",firstName:"Demo",lastName:"Test"}]);
  mock.unit.mockResolvedValueOnce({id:"u"}).mockResolvedValueOnce(null);
  expect(await searchStaff(scope,"Demo")).toEqual([]);
  mock.account.mockResolvedValueOnce({id:"manager"}).mockResolvedValueOnce(null);
  expect(await searchStaff(scope,"Demo")).toEqual([]);
  for(const ended of [true,false]){
    mock.account.mockResolvedValueOnce({id:"manager"}).mockResolvedValueOnce(null);
    expect(await unitStaff(scope,ended)).toBeNull();
  }
});

test("same names and suffixes still identify different people across multiple functions without extra contacts",async()=>{
  const people=["abc123456","def123456"].map(id=>({id,firstName:"Demo",lastName:"Test"}));
  mock.search.mockResolvedValue([...people].reverse());
  const options=await searchStaff(scope,"Demo");
  expect(options.map(o=>o.name)).toEqual(["Demo Test · Person 2","Demo Test · Person 1"]);
  mock.list.mockResolvedValue([people[0]!,people[1]!,people[0]!].map((person,i)=>({
    personId:person.id,id:"assignment"+i,person,functionKey:i===2?"ANDERE:Zweitrolle":"TRAINER",updatedAt:new Date()
  })));
  const result=await unitStaff(scope);
  expect(result?.map(r=>r.name)).toEqual([options[1]!.name,options[0]!.name,options[1]!.name]);
  expect(result?.[0]).not.toHaveProperty("personId");
});

test("invalid hierarchy and a grant revoked at transaction entry cannot write or disclose staff",async()=>{
  mock.unit.mockResolvedValueOnce(null);
  expect(await unitStaff(scope)).toBeNull();
  mock.account.mockResolvedValueOnce({id:"manager"}).mockResolvedValueOnce(null);
  expect(await saveStaff(scope,form())).toBeTruthy();
  mock.account.mockResolvedValueOnce({id:"manager"}).mockResolvedValueOnce(null);
  expect(await setStaffStatus(scope,"link",new Date().toISOString(),"end")).toBeTruthy();
  expect(mock.read).not.toHaveBeenCalled();
  expect(mock.insert).not.toHaveBeenCalled();
  expect(mock.update).not.toHaveBeenCalled();
  expect(mock.audit).not.toHaveBeenCalled();
});
