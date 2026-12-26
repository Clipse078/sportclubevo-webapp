import { beforeEach, expect, test, vi } from "vitest";

const mocks=vi.hoisted(()=>({
  session:vi.fn(),tenant:vi.fn(),reviewers:vi.fn(),club:vi.fn(),read:vi.fn(),write:vi.fn(),refresh:vi.fn()
}));
vi.mock("server-only",()=>({}));
vi.mock("next/navigation",()=>({
  notFound:()=>{throw Error("denied")},
  redirect:()=>{throw Error("redirect")}
}));
vi.mock("next/cache",()=>({revalidatePath:mocks.refresh}));
vi.mock("@/lib/tenants/active-tenant",()=>({requireActiveTenantId:mocks.tenant}));
vi.mock("@/lib/permissions/require-any-permission",()=>({requireAnyPermission:mocks.session}));
vi.mock("@/lib/permissions/tenant-administration",()=>({TENANT_ADMINISTRATION_PERMISSIONS:["admin"]}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  $queryRaw:mocks.read,$executeRaw:mocks.write,
  user:{findMany:mocks.reviewers},tenant:{findUnique:mocks.club}
}}));
import { caseContext,ticket,summaries } from "./store";
import { compareCorrection, saveCase } from "./save";

const id="00000000-0000-4000-8000-000000000001";
const report={creator:"a",owner:"a",readers:["a"],measures:[],state:"active",title:"Demo",
  facts:"Fiktiv",category:"Test",occurred:"2026-01-01",due:""};
const note=()=>{
  const data=new FormData();
  data.set("action","note");data.set("reason","Fiktiv");
  return data;
};
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.tenant.mockResolvedValue("t");
  mocks.session.mockResolvedValue({user:{id:"a"}});
  mocks.reviewers.mockResolvedValue([{id:"a",firstName:"Test",lastName:"A"}]);
  mocks.club.mockResolvedValue({timezone:"UTC"});
});
test("case context rejects impersonation and revoked membership before loading any case",async()=>{
  for(const patch of [{isImpersonating:true},{effectiveUserId:"b"}]){
    mocks.session.mockResolvedValueOnce({user:{id:"a",...patch}});
    await expect(caseContext()).rejects.toThrow("denied");
  }
  mocks.reviewers.mockResolvedValue([]);
  await expect(caseContext()).rejects.toThrow("denied");
  const where=mocks.reviewers.mock.calls[0][0].where;
  expect(where.tenantMemberships.some).toMatchObject({tenantId:"t",isActive:true,tenant:{status:"ACTIVE"}});
  expect(where.userPermissionOverrides.none).toMatchObject({tenantId:"t",effect:"DENY",permission:{
    scope:"TENANT",grantableByAdmin:true,key:{in:["users.manage_memberships"]}}});
  expect(where.userRoles.some).toMatchObject({tenantId:"t",orgUnitId:null,scopeMode:null,role:{tenantId:"t",scope:"TENANT",isArchived:false}});
  expect(mocks.read).not.toHaveBeenCalled();
});
test("tenant switch and actor switch cannot write",async()=>{
  expect(await saveCase("other","a",id,1,"",note())).toContain("Konto");
  expect(await saveCase("t","other",id,1,"",note())).toContain("Konto");
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.write).not.toHaveBeenCalled();
});
test("a missing current grant prevents both history and mutation",async()=>{
  const ctx=await caseContext();
  mocks.read.mockResolvedValue([{body:{...report,readers:["b"]},revision:1}]);
  await expect(ticket(ctx,id)).rejects.toThrow("denied");
  expect(mocks.read).toHaveBeenCalledTimes(1);
  expect(mocks.read.mock.calls[0].slice(1)).toEqual(["t",id,"a"]);
  await expect(saveCase("t","a",id,1,"",note())).rejects.toThrow("denied");
  expect(mocks.write).not.toHaveBeenCalled();
});
test("a racing revocation or update cannot return stale history or overwrite the new revision",async()=>{
  const ctx=await caseContext();
  mocks.read.mockResolvedValueOnce([{body:report,revision:1}]).mockResolvedValueOnce([]);
  await expect(ticket(ctx,id)).rejects.toThrow("denied");
  const history=mocks.read.mock.calls[1][0].join("");
  expect(history).toContain("max(revision)");
  expect(history).toContain("latest.body->'readers'");
  mocks.read.mockResolvedValue([{body:report,revision:2}]);
  expect(await saveCase("t","a",id,1,"",note())).toContain("geändert");
  expect(mocks.write).not.toHaveBeenCalled();
  mocks.write.mockResolvedValue(0);
  expect(await saveCase("t","a",id,2,"",note())).toContain("geändert");
  expect(mocks.write.mock.calls[0][0].join("")).toContain("ON CONFLICT (tenant,id,revision) DO NOTHING");
  expect(mocks.refresh).not.toHaveBeenCalled();
});
test("case member without leadership cannot change the outcome through the server action",async()=>{
  mocks.read.mockResolvedValue([{body:{...report,creator:"b",owner:"b",readers:["a","b"]},revision:2}]);
  const data=note();
  data.set("action","close");
  expect(await saveCase("t","a",id,2,"",data)).toContain("Fallleitung");
  expect(mocks.write).not.toHaveBeenCalled();
});
test("server binds result to current delegate and actual actor, without allowing case closure",async()=>{
  const body={...report,creator:"b",owner:"b",readers:["a","b"],measures:[
    {title:"Fiktiv",due:"2027-01-01",responsible:"a",done:false},
  ]};
  mocks.read.mockResolvedValue([{body,revision:2}]);
  mocks.write.mockResolvedValue(1);
  const data=new FormData();
  data.set("action","sendResult");
  data.set("result","Übung");
  data.set("index","0");
  data.set("author","b");
  data.set("done","true");
  await expect(saveCase("t","a",id,2,"",data)).rejects.toThrow("redirect");
  const persisted=JSON.parse(mocks.write.mock.calls[0][4]);
  expect(persisted.measures[0]).toMatchObject({done:false,feedback:{author:"a",result:"Übung"}});
  expect(persisted.readers).toEqual(["a","b"]);
  mocks.read.mockResolvedValue([{body:{...body,readers:["b"]},revision:3}]);
  await expect(saveCase("t","a",id,3,"",data)).rejects.toThrow("denied");
  expect(mocks.write).toHaveBeenCalledTimes(1);
});

test("selective revocation uses latest readers and records who lost leadership in the private revision",async()=>{
  const body={...report,state:"archived",readers:["a","b","c"],owner:"b"};
  mocks.reviewers.mockResolvedValue(["a","b","c"].map(id=>({id,firstName:"Test",lastName:id})));
  mocks.read.mockResolvedValue([{body,revision:6}]);
  mocks.write.mockResolvedValue(1);
  const data=note();
  data.set("action","revoke");data.set("reader","b");
  await expect(saveCase("t","a",id,6,"",data)).rejects.toThrow("redirect");
  const args=mocks.write.mock.calls[0];
  expect(JSON.parse(args[4])).toMatchObject({state:"archived",owner:"a",readers:["a","c"]});
  expect(args[7]).toContain("Ohne Zugriff · Test b · Leitung · Test a");
  expect(mocks.refresh).toHaveBeenCalledWith("/dashboard/vorfaelle-disziplin");
});

test("case selectors distinguish homonyms without fetching contact information",async()=>{
  const accounts=[
    {id:"test-000001",firstName:"Demo",lastName:"Gleich"},
    {id:"test-000002",firstName:"demo ",lastName:"gleich"},
    {id:"a",firstName:"",lastName:""},
    {id:"b",firstName:"",lastName:""},
    {id:"c",firstName:"Test",lastName:"Solo"},
  ];
  mocks.reviewers.mockResolvedValueOnce(accounts);
  const ctx=await caseContext();
  expect(ctx.reviewers.map(r=>r.name)).toEqual(["Demo Gleich · Konto 000001","demo gleich · Konto 000002",
    "Konto 1","Konto 2","Test Solo"]);
  expect(ctx.eligible).toEqual(accounts.map(a=>a.id));
  expect(mocks.reviewers.mock.calls[0][0].select).toEqual({id:true,firstName:true,lastName:true});
  mocks.reviewers.mockResolvedValueOnce([...accounts].reverse());
  expect((await caseContext()).reviewers.reverse()).toEqual(ctx.reviewers);
});

test("corrections disclose changed fields only after current and historical access checks",async()=>{
  const live={body:report,revision:5};
  const previous={...report,facts:"Erste Beobachtung",due:"2026-12-18"};
  mocks.read.mockResolvedValueOnce([live]).mockResolvedValueOnce([previous,report]).mockResolvedValueOnce([live]);
  expect(await compareCorrection("t","a",id,5,2)).toEqual([
    {label:"Sachverhalt",before:previous.facts,after:report.facts},
    {label:"Wiedervorlage",before:"18.12.2026",after:"Keine"}
  ]);
  const [sql,...params]=mocks.read.mock.calls[1];
  expect(sql.join("")).toContain("body->'readers'");
  expect(params).toEqual(["t",id,1,2,1,"a"]);
  expect(mocks.write).not.toHaveBeenCalled();
});
test("comparison denies another context, committee-only reader, absent historical grant and stale revision",async()=>{
  for(const [tenant,actor,rev] of [["x","a",2],["t","b",2],["t","a",1],["t","a",2.5],["t","a",4]] as const)
    expect(await compareCorrection(tenant,actor,id,3,rev)).toBeNull();
  expect(mocks.read).not.toHaveBeenCalled();
  const live={body:report,revision:3};
  mocks.read.mockResolvedValueOnce([{body:{...report,creator:"b",owner:"b"},revision:3}]);
  expect(await compareCorrection("t","a",id,3,2)).toBeNull();
  expect(mocks.read).toHaveBeenCalledTimes(1);
  mocks.read.mockResolvedValueOnce([live]).mockResolvedValueOnce([report]);
  expect(await compareCorrection("t","a",id,3,2)).toBeNull();
  mocks.read.mockResolvedValueOnce([live]).mockResolvedValueOnce([report,report])
    .mockResolvedValueOnce([{...live,revision:4}]);
  expect(await compareCorrection("t","a",id,3,2)).toBeNull();
  mocks.read.mockResolvedValueOnce([live]).mockResolvedValueOnce([report,report]).mockResolvedValueOnce([]);
  await expect(compareCorrection("t","a",id,3,2)).rejects.toThrow("denied");
  expect(mocks.write).not.toHaveBeenCalled();
});

test("reviewer labels never collide with literal names or look-alike account suffixes",async()=>{
  const accounts=["","Konto 1","Fiktiv","Ｆiktiv","Fiktiv · Konto 1"].map((name,i)=>({
    id:"example-"+i+(i===2?"Abc123":"abc123"),firstName:name,lastName:""
  }));
  const actor={id:"a",firstName:"Beispiel",lastName:""};
  mocks.reviewers.mockResolvedValue([actor,...accounts]);
  const {reviewers}=await caseContext();
  const keys=reviewers.map(r=>r.name.normalize("NFKC").toLowerCase());
  expect(new Set(keys).size).toBe(reviewers.length);
  expect(keys).toContain("konto 2");
  mocks.reviewers.mockResolvedValue([actor,...accounts].reverse());
  expect((await caseContext()).reviewers.reverse()).toEqual(reviewers);
});

test("losing the live admin grant while reading hides even counts and already-fetched history",async()=>{
  const ctx=await caseContext();
  mocks.reviewers.mockResolvedValue([]);
  mocks.read.mockResolvedValueOnce([{title:"Test"}])
    .mockResolvedValueOnce([{body:report,revision:1}]).mockResolvedValueOnce([{revision:1}]);
  await expect(summaries(ctx)).rejects.toThrow("denied");
  await expect(ticket(ctx,id)).rejects.toThrow("denied");
  expect(mocks.reviewers.mock.calls.slice(1)).toHaveLength(2);
  for(const [args] of mocks.reviewers.mock.calls.slice(1)){
    expect(args.select).toEqual({id:true});
    expect(args.where).toEqual({...mocks.reviewers.mock.calls[0][0].where,id:{in:["a"]}});
  }
});

test("account or committee grant revoked during a write prevents an audit revision",async()=>{
  const a={id:"a",firstName:"Demo",lastName:"A"},b={...a,id:"b"};
  const data=new FormData();
  data.set("action","assign");data.set("owner","a");data.append("committee","b");
  mocks.read.mockResolvedValue([{body:report,revision:1}]);
  mocks.reviewers.mockResolvedValueOnce([a,b]).mockResolvedValueOnce([a])
    .mockResolvedValueOnce([a]).mockResolvedValueOnce([]);
  await expect(saveCase("t","a",id,1,"",data)).rejects.toThrow("denied");
  expect(mocks.reviewers.mock.calls[1][0].where.id.in).toEqual(["a","b"]);
  await expect(saveCase("t","a",id,1,"",note())).rejects.toThrow("denied");
  expect(mocks.write).not.toHaveBeenCalled();
  expect(mocks.refresh).not.toHaveBeenCalled();
});
