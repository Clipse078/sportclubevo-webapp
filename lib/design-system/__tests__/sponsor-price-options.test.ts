import { beforeEach, expect, it, vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { loadSponsorPricesAction } from "@/lib/sponsoring/engagements/sponsor-products";

const m = vi.hoisted(()=>({
  gate:vi.fn(),fresh:vi.fn(),transaction:vi.fn(),read:vi.fn(),sponsor:vi.fn(),admin:vi.fn(),
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:m.transaction}}));
vi.mock("@/lib/sponsoring/sponsor-api-access",()=>({requireSponsorApiManage:m.gate}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordSources:m.fresh}));

const user={id:"user",activeTenantId:"club"};
const ctx={tenantId:"club",tenantKey:"club-key",session:{user},authorization:{canManageSponsorData:true}};
const price={name:"Trikotsponsor Saison 26/27",amountMinor:75035,category:"Sponsoring"};
const read=()=>loadSponsorPricesAction("club","sponsor","user");
const tx={clubInvoiceProfile:{findUnique:m.read},sponsorOrganisation:{findFirst:m.sponsor},userRole:{count:m.admin}};
const both=[P.FINANCE_VIEW,P.FINANCE_ADMIN];

beforeEach(()=>{
  vi.resetAllMocks();
  m.gate.mockResolvedValue({ok:true,ctx});
  m.fresh.mockResolvedValue({tenant:[...both,P.SPONSORING_MANAGE],platform:[],denied:new Set()});
  m.transaction.mockImplementation(fn=>fn(tx));
  m.sponsor.mockResolvedValue({id:"sponsor"});
  m.read.mockResolvedValue({products:[
    {...price,privateNote:"internal"},{...price,name:"Camp",category:"Trainingslager"},
    {...price,name:"Business Club",amountMinor:125000},
  ],issuer:"private"});
});

it("projects only sponsoring name and reference price for active dual-authorized staff",async()=>{
  expect(await read()).toEqual({kind:"ready",products:[
    {name:"Business Club",amountMinor:125000},{name:price.name,amountMinor:75035},
  ]});
  expect(m.transaction.mock.calls[0]![1]).toEqual({isolationLevel:"RepeatableRead"});
  expect(m.fresh).toHaveBeenCalledWith(tx,{tenantId:"club",tenantKey:"club-key",userId:"user"});
  expect(m.sponsor).toHaveBeenCalledExactlyOnceWith({where:{tenantId:"club",id:"sponsor",status:"ACTIVE"},select:{id:true}});
  expect(m.read).toHaveBeenCalledExactlyOnceWith({where:{tenantId:"club"},select:{products:true}});
});
it("stops invalid scope, readers, impersonation and tenant switches before any catalogue lookup",async()=>{
  expect(await loadSponsorPricesAction("club","a/b","user")).toEqual({kind:"hidden"});
  expect(await loadSponsorPricesAction("other","sponsor","user")).toEqual({kind:"hidden"});
  for(const result of [{ok:false},{ok:true,ctx:{...ctx,authorization:{canManageSponsorData:false}}},
    ...[{id:"other"},{isImpersonating:true},{activeTenantId:"other"},{effectiveUserId:"other"}].map(o=>
      ({ok:true,ctx:{...ctx,session:{user:{...user,...o}}}}))]){
    m.gate.mockResolvedValueOnce(result);
    expect(await read()).toEqual({kind:"hidden"});
  }
  expect(m.transaction).not.toHaveBeenCalled();
});
it("requires active membership, sponsor management and both Finance rights on every read",async()=>{
  for (const permissions of [null,...[both,[P.SPONSORING_MANAGE],[P.SPONSORING_MANAGE,P.FINANCE_VIEW],
    [P.SPONSORING_MANAGE,P.FINANCE_ADMIN]].map(tenant=>({tenant,platform:[],denied:new Set()}))]){
    m.fresh.mockResolvedValueOnce(permissions);
    expect(await read()).toEqual({kind:"hidden"});
  }
  expect(m.sponsor).not.toHaveBeenCalled();
  expect(m.read).not.toHaveBeenCalled();
});
it("rechecks the existing admin role and never grants finance access through it",async()=>{
  m.gate.mockResolvedValue({ok:true,ctx:{...ctx,authorization:{canManageSponsorData:true,canDeleteSponsorData:true}}});
  m.fresh.mockResolvedValue({tenant:both,platform:[],denied:new Set()});
  m.admin.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
  expect(await read()).toEqual({kind:"hidden"});
  expect((await read()).kind).toBe("ready");
  expect(m.admin).toHaveBeenLastCalledWith({where:{userId:"user",orgUnitId:null,scopeMode:null,user:{isActive:true},OR:[
    {tenantId:null,orgUnitId:null,scopeMode:null,user:{isActive:true},role:{key:"super_admin",scope:"PLATFORM",tenantId:null,isArchived:false,isTemplate:false}},
    {tenantId:"club",orgUnitId:null,scopeMode:null,role:{key:"club_admin__club-key",scope:"TENANT",tenantId:"club",isArchived:false,isTemplate:false,isSystem:true}},
  ]}});
  m.fresh.mockResolvedValueOnce({tenant:both,platform:[],denied:new Set([P.SPONSORING_MANAGE])});
  expect(await read()).toEqual({kind:"hidden"});
  expect(m.admin).toHaveBeenCalledTimes(2);
  m.fresh.mockResolvedValueOnce({tenant:[],platform:[],denied:new Set()});
  expect(await read()).toEqual({kind:"hidden"});
  expect(m.read).toHaveBeenCalledTimes(1);
});
it("prevents reads for missing, inactive or foreign sponsors and hides provider errors",async()=>{
  m.sponsor.mockResolvedValueOnce(null).mockResolvedValueOnce({id:"another"});
  expect(await read()).toEqual({kind:"hidden"});
  expect(await read()).toEqual({kind:"hidden"});
  expect(m.read).not.toHaveBeenCalled();
  m.read.mockRejectedValueOnce(new Error("private")).mockResolvedValueOnce(null);
  expect(await read()).toEqual({kind:"unavailable"});
  expect(await read()).toEqual({kind:"hidden"});
});
it("never offers an invalid, duplicate or unbounded price list",async()=>{
  for (const products of [[price,price],[{...price,amountMinor:-1}],[{...price,amountMinor:1.1}],
    Array.from({length:201},(_,i)=>({...price,name:"Product "+i}))]){
    m.read.mockResolvedValueOnce({products});
    expect(await read()).toEqual({kind:"unavailable"});
  }
});
