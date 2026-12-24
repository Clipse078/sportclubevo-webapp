import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {db,transaction,access,audit}=vi.hoisted(()=>{
 const db={
  $queryRaw:vi.fn(),sponsorOrganisation:{findFirst:vi.fn(),update:vi.fn(),delete:vi.fn()},
  sponsorContact:{findFirst:vi.fn()},sponsorContract:{findFirst:vi.fn()},sponsorEngagement:{findFirst:vi.fn()},
  clubInvoice:{findFirst:vi.fn()},clubFinanceParty:{findFirst:vi.fn()},communicationThread:{findFirst:vi.fn()},
  communicationCenterContextLink:{findFirst:vi.fn()},
 };
 return {db,transaction:vi.fn(),access:vi.fn(),audit:vi.fn()};
});
vi.mock("@/lib/db/prisma",()=>({prisma:{...db,$transaction:transaction}}));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:audit}));
vi.mock("@/lib/sponsoring/sponsor-api-access",()=>({requireSponsorApiManage:access,requireSponsorApiView:access}));
import { PATCH, DELETE } from "@/app/api/sponsoring/organisations/[id]/route";
const ctx={params:Promise.resolve({id:"synthetic"})};
const request=(method:string,body:Record<string,unknown>)=>new NextRequest("https://example.invalid/api/sponsoring/organisations/synthetic",{method,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
const auth=(admin=false,impersonating=false)=>({ok:true,ctx:{tenantId:"club-a",session:{user:{id:"actor",isImpersonating:impersonating}},authorization:{canDeleteSponsorData:admin}}});
const active={id:"synthetic",name:"Example AG",status:"ACTIVE"};
const archived={...active,status:"INACTIVE"};

beforeEach(()=>{
 vi.resetAllMocks();
 transaction.mockImplementation(async callback=>callback(db));
 access.mockResolvedValue(auth());
 db.$queryRaw.mockImplementation(async(parts:TemplateStringsArray)=>parts.join("").includes("PlatformCommunication")?[{linked:false}]:[]);
 db.sponsorOrganisation.findFirst.mockResolvedValue(active);
 db.sponsorOrganisation.update.mockResolvedValue(active);
 db.sponsorOrganisation.delete.mockResolvedValue(archived);
});

describe("Sponsor lifecycle API",()=>{
 it("archives and restores on the authorised tenant with an atomic audit",async()=>{
  expect((await PATCH(request("PATCH",{status:"INACTIVE",expectedStatus:"ACTIVE"}),ctx)).status).toBe(200);
  expect(db.sponsorOrganisation.update).toHaveBeenCalledWith({where:{tenantId:"club-a",id:"synthetic"},data:{status:"INACTIVE"},select:{id:true}});
  expect(audit).toHaveBeenCalledWith(db,expect.objectContaining({tenantId:"club-a",actorUserId:"actor",action:"sponsor.archived"}));
  db.sponsorOrganisation.findFirst.mockResolvedValue(archived);
  expect((await PATCH(request("PATCH",{status:"ACTIVE",expectedStatus:"INACTIVE"}),ctx)).status).toBe(200);
  expect(audit).toHaveBeenLastCalledWith(db,expect.objectContaining({action:"sponsor.restored"}));
 });
 it("rejects stale updates, cross-tenant misses and mixed master data/status payloads",async()=>{
  expect((await PATCH(request("PATCH",{status:"ACTIVE",expectedStatus:"INACTIVE"}),ctx)).status).toBe(409);
  db.sponsorOrganisation.findFirst.mockResolvedValue(null);
  expect((await PATCH(request("PATCH",{status:"INACTIVE",expectedStatus:"ACTIVE"}),ctx)).status).toBe(404);
  expect(db.sponsorOrganisation.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"club-a",id:"synthetic"}}));
  expect((await PATCH(request("PATCH",{status:"INACTIVE",expectedStatus:"ACTIVE",name:"Other"}),ctx)).status).toBe(400);
  expect(db.sponsorOrganisation.update).not.toHaveBeenCalled();
  expect(audit).not.toHaveBeenCalled();
 });
 it("requires manager rights and prevents impersonated lifecycle changes",async()=>{
  access.mockResolvedValueOnce({ok:false,response:new Response(null,{status:403})});
  expect((await PATCH(request("PATCH",{status:"INACTIVE",expectedStatus:"ACTIVE"}),ctx)).status).toBe(403);
  access.mockResolvedValue(auth(true,true));
  expect((await PATCH(request("PATCH",{status:"INACTIVE",expectedStatus:"ACTIVE"}),ctx)).status).toBe(403);
  expect((await DELETE(request("DELETE",{confirmation:"Example AG"}),ctx)).status).toBe(403);
  expect(transaction).not.toHaveBeenCalled();
 });
 it("permits rename through the existing manager path and reports duplicate/invalid names",async()=>{
  expect((await PATCH(request("PATCH",{name:"  New Example AG  "}),ctx)).status).toBe(200);
  expect(db.sponsorOrganisation.update).toHaveBeenCalledWith(expect.objectContaining({where:{id:"synthetic",tenantId:"club-a"},data:{name:"New Example AG"}}));
  expect((await PATCH(request("PATCH",{name:" "}),ctx)).status).toBe(400);
  db.sponsorOrganisation.update.mockRejectedValueOnce({code:"P2002"});
  expect((await PATCH(request("PATCH",{name:"Duplicate"}),ctx)).status).toBe(400);
 });
 it("requires actual admin authority, prior archive and exact current name",async()=>{
  expect((await DELETE(request("DELETE",{confirmation:"Example AG"}),ctx)).status).toBe(403);
  access.mockResolvedValue(auth(true));
  expect((await DELETE(request("DELETE",{confirmation:"Example AG"}),ctx)).status).toBe(409);
  db.sponsorOrganisation.findFirst.mockResolvedValue(archived);
  expect((await DELETE(request("DELETE",{confirmation:"example AG"}),ctx)).status).toBe(400);
  expect(db.sponsorOrganisation.delete).not.toHaveBeenCalled();
  expect(audit).not.toHaveBeenCalled();
 });
 for(const key of ["sponsorContact","sponsorContract","sponsorEngagement","clubInvoice","clubFinanceParty","communicationThread","communicationCenterContextLink"] as const){
  it("retains archived sponsors referenced by "+key,async()=>{
    access.mockResolvedValue(auth(true));db.sponsorOrganisation.findFirst.mockResolvedValue(archived);
    db[key].findFirst.mockResolvedValue({id:"linked"});
    expect((await DELETE(request("DELETE",{confirmation:"Example AG"}),ctx)).status).toBe(409);
    expect(db.sponsorOrganisation.delete).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });
 }
 it("blocks communication JSON references and handles an FK conflict without reporting success",async()=>{
  access.mockResolvedValue(auth(true));db.sponsorOrganisation.findFirst.mockResolvedValue(archived);
  db.$queryRaw.mockImplementation(async(parts:TemplateStringsArray)=>parts.join("").includes("PlatformCommunication")?[{linked:true}]:[]);
  expect((await DELETE(request("DELETE",{confirmation:"Example AG"}),ctx)).status).toBe(409);
  expect(db.sponsorOrganisation.delete).not.toHaveBeenCalled();
  db.$queryRaw.mockResolvedValue([]);db.sponsorOrganisation.delete.mockRejectedValueOnce({code:"P2003"});
  expect((await DELETE(request("DELETE",{confirmation:"Example AG"}),ctx)).status).toBe(409);
  expect(audit).not.toHaveBeenCalled();
 });
 it("hard deletes only an unlinked archived sponsor within the active tenant, with audit",async()=>{
  access.mockResolvedValue(auth(true));db.sponsorOrganisation.findFirst.mockResolvedValue(archived);
  expect((await DELETE(request("DELETE",{confirmation:"Example AG",tenantId:"club-b"}),ctx)).status).toBe(200);
  expect(db.sponsorOrganisation.delete).toHaveBeenCalledWith({where:{tenantId:"club-a",id:"synthetic",status:"INACTIVE"},select:{id:true}});
  expect(audit).toHaveBeenCalledWith(db,expect.objectContaining({tenantId:"club-a",actorUserId:"actor",action:"sponsor.deleted"}));
 });
});

describe("Sponsor channel visibility",()=>{
 it("audits an explicit channel switch, without changing billing or the other channel",async()=>{
  db.sponsorOrganisation.findFirst.mockResolvedValue({...active,infoboardVisible:null,websiteVisible:false});
  expect((await PATCH(request("PATCH",{channel:"infoboard",visible:true,expected:null}),ctx)).status).toBe(200);
  expect(db.sponsorOrganisation.update).toHaveBeenCalledWith({where:{tenantId:"club-a",id:"synthetic"},data:{infoboardVisible:true},select:{id:true}});
  expect(audit).toHaveBeenCalledWith(db,expect.objectContaining({action:"sponsor.infoboard.visibility",beforeJson:{visible:null},afterJson:{visible:true}}));
  expect((await PATCH(request("PATCH",{channel:"website",visible:true,expected:false}),ctx)).status).toBe(200);
  expect(db.sponsorOrganisation.update).toHaveBeenLastCalledWith({where:{tenantId:"club-a",id:"synthetic"},data:{websiteVisible:true},select:{id:true}});
 });
 it("rejects stale, archived, invalid and impersonated channel changes",async()=>{
  db.sponsorOrganisation.findFirst.mockResolvedValue({...active,infoboardVisible:true,websiteVisible:false});
  expect((await PATCH(request("PATCH",{channel:"infoboard",visible:false,expected:null}),ctx)).status).toBe(409);
  db.sponsorOrganisation.findFirst.mockResolvedValue({...archived,infoboardVisible:null,websiteVisible:false});
  expect((await PATCH(request("PATCH",{channel:"website",visible:true,expected:false}),ctx)).status).toBe(409);
  expect((await PATCH(request("PATCH",{channel:"website",visible:true,expected:null}),ctx)).status).toBe(400);
  access.mockResolvedValue(auth(true,true));
  expect((await PATCH(request("PATCH",{channel:"website",visible:true,expected:false}),ctx)).status).toBe(403);
  expect(db.sponsorOrganisation.update).not.toHaveBeenCalled();
 });
});

it("rejects publication writes cleanly before migration, without mutation or audit",async()=>{
 db.sponsorOrganisation.findFirst.mockRejectedValueOnce({code:"P2022",message:"The column `SponsorOrganisation.infoboardVisible` does not exist."});
 const response=await PATCH(request("PATCH",{channel:"infoboard",visible:true,expected:null}),ctx);
 expect(response.status).toBe(503);
 expect(db.sponsorOrganisation.update).not.toHaveBeenCalled();
 expect(audit).not.toHaveBeenCalled();
});
