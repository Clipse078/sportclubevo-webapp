import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { normalizeSponsorDetails, readSponsorCompanyFields } from "@/lib/sponsoring/sponsor-billing-details";

const db = vi.hoisted(() => ({ findFirst: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { sponsorOrganisation: db } }));
const access = vi.hoisted(() => ({ manage: vi.fn(), view: vi.fn() }));
vi.mock("@/lib/sponsoring/sponsor-api-access", () => ({
  requireSponsorApiManage: access.manage, requireSponsorApiView: access.view,
}));
import { PATCH, GET } from "@/app/api/sponsoring/organisations/[id]/route";
import { POST } from "@/app/api/sponsoring/organisations/route";
const ctx = { params: Promise.resolve({ id:"synthetic" }) };
const request = (method:string, body:Record<string,unknown>) => new NextRequest("https://example.invalid/api/sponsoring/organisations/synthetic", { method, headers:{"content-type":"application/json"}, body:JSON.stringify(body) });

beforeEach(() => {
  vi.resetAllMocks();
  db.findFirst.mockResolvedValue({id:"synthetic", companyCity:"Basel"});
  db.update.mockResolvedValue({id:"synthetic"});
  db.create.mockResolvedValue({id:"synthetic"});
  access.manage.mockResolvedValue({ok:true,ctx:{tenantId:"club-a"}});
  access.view.mockResolvedValue({ok:true,ctx:{tenantId:"club-a"}});
});

describe("Sponsor company contact metadata", () => {
  it("accepts international and partial addresses without deriving invoice recipients", () => {
    expect(normalizeSponsorDetails({ companyStreet:"  Rue du Test 3  ", companyPostalCode:"SW1A 1AA", companyCity:"東京都", companyCountry:"France", companyPhone:"+41 (0)61 555 00 00", companyEmail:"info@example.invalid", websiteUrl:"https://example.invalid" }))
      .toEqual({ companyStreet:"Rue du Test 3", companyPostalCode:"SW1A 1AA", companyCity:"東京都", companyCountry:"France", companyPhone:"+41 (0)61 555 00 00", companyEmail:"info@example.invalid", websiteUrl:"https://example.invalid/" });
    expect(normalizeSponsorDetails({ companyCity:"Basel", companyPhone:" " })).toEqual({companyCity:"Basel",companyPhone:null});
    expect(normalizeSponsorDetails({ companyEmail:null })).toEqual({companyEmail:null});
    expect(normalizeSponsorDetails({})).toEqual({});
    expect(readSponsorCompanyFields({companyCity:"Basel"})).toMatchObject({companyCity:"Basel",companyStreet:"",companyPhone:"",websiteUrl:""});
  });
  it("rejects invalid metadata without weakening billing validation", () => {
    for (const input of [{companyEmail:"bad"}, {companyPhone:"javascript:alert(1)"}, {companyStreet:"a\nb"}, {companyPostalCode:"a".repeat(25)}, {companyCity:123}, {websiteUrl:"javascript:alert(1)"}, {invoiceEmail:"bad"}]) {
      expect(() => normalizeSponsorDetails(input)).toThrow();
    }
  });
  it("saves only changed general metadata on the authorised tenant and never modifies billing", async () => {
    expect((await PATCH(request("PATCH",{tenantId:"club-b", companyPhone:"+41 61 555 00 00", companyEmail:"info@example.invalid"}),ctx)).status).toBe(200);
    expect(db.update).toHaveBeenCalledWith({where:{id:"synthetic",tenantId:"club-a"},data:{companyPhone:"+41 61 555 00 00",companyEmail:"info@example.invalid"},select:{id:true}});
    db.findFirst.mockResolvedValueOnce(null);
    expect((await PATCH(request("PATCH",{companyCity:"Other"}),ctx)).status).toBe(404);
    expect(db.update).toHaveBeenCalledTimes(1);
    access.manage.mockResolvedValueOnce({ok:false,response:new Response(null,{status:403})});
    expect((await PATCH(request("PATCH",{companyCity:"Other"}),ctx)).status).toBe(403);
    expect(db.update).toHaveBeenCalledTimes(1);
  });
  it("exposes metadata through tenant-scoped read and create endpoints", async () => {
    expect((await GET(request("POST",{}),ctx)).status).toBe(200);
    expect(db.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{id:"synthetic",tenantId:"club-a"},select:expect.objectContaining({companyStreet:true,companyPhone:true,companyEmail:true})}));
    expect((await POST(request("POST",{tenantId:"club-b",name:"Example",companyCity:"Basel",companyEmail:"info@example.invalid"}))).status).toBe(201);
    expect(db.create).toHaveBeenCalledWith({data:expect.objectContaining({tenantId:"club-a",companyCity:"Basel",companyEmail:"info@example.invalid"}),select:{id:true}});
    expect((await POST(request("POST",{name:"Invalid",companyEmail:"bad"}))).status).toBe(400);
    expect(db.create).toHaveBeenCalledTimes(1);
  });
});

describe("Linked sponsor billing address", () => {
  const company={companyStreet:"Musterstrasse 12a",companyPostalCode:"4123",companyCity:"Allschwil",companyCountry:"Schweiz"};
  const structured={invoiceStreet:"Musterstrasse",invoiceHouseNumber:"12a",invoicePostalCode:"4123",invoiceCity:"Allschwil",invoiceCountryCode:"CH"};
  it("derives QR fields on opt-in and leaves distinct billing email untouched",()=>{
    expect(normalizeSponsorDetails({...company,invoiceAddressSameAsCompany:true,invoiceEmail:"billing@example.invalid"})).toEqual({...company,...structured,invoiceAddressSameAsCompany:true,invoiceEmail:"billing@example.invalid"});
    const existing={...company,...structured,invoiceAddressSameAsCompany:true};
    expect(normalizeSponsorDetails({companyCity:"Basel"},existing)).toEqual({...structured,companyCity:"Basel",invoiceCity:"Basel"});
    expect(normalizeSponsorDetails({companyPhone:"+41 61 555 00 00"},existing)).toEqual({companyPhone:"+41 61 555 00 00"});
    expect(normalizeSponsorDetails({invoiceAddressSameAsCompany:false},existing)).toEqual({invoiceAddressSameAsCompany:false});
    expect(()=>normalizeSponsorDetails({companyStreet:null},existing)).toThrow();
    expect(()=>normalizeSponsorDetails({invoiceBillingAddress:null},existing)).toThrow();
    expect(()=>normalizeSponsorDetails({...company,companyCountry:""},)).not.toThrow();
    expect(()=>normalizeSponsorDetails({...company,companyCountry:"",invoiceAddressSameAsCompany:true})).toThrow();
    expect(()=>normalizeSponsorDetails({...company,invoiceAddressSameAsCompany:"true"})).toThrow();
  });
  it("persists opt-in with tenant scope and rejects stale concurrent changes",async()=>{
    const updatedAt=new Date("2026-12-23T10:00:00Z");
    db.findFirst.mockResolvedValueOnce({id:"synthetic",...company,invoiceAddressSameAsCompany:false,updatedAt});
    expect((await PATCH(request("PATCH",{invoiceAddressSameAsCompany:true}),ctx)).status).toBe(200);
    expect(db.update).toHaveBeenCalledWith({where:{id:"synthetic",tenantId:"club-a",updatedAt},data:{...structured,invoiceAddressSameAsCompany:true},select:{id:true}});
    db.findFirst.mockResolvedValueOnce({id:"synthetic",...company,invoiceAddressSameAsCompany:true,updatedAt});
    db.update.mockRejectedValueOnce({code:"P2025"});
    expect((await PATCH(request("PATCH",{companyCity:"Basel"}),ctx)).status).toBe(400);
  });
});


describe("Sponsor detail during publication migration", () => {
  it("retries only known missing publication columns, retaining the active tenant", async () => {
    db.findFirst.mockRejectedValueOnce({code:"P2022",message:"The column `SponsorOrganisation.infoboardVisible` does not exist in the current database.",meta:{modelName:"SponsorOrganisation"}});
    db.findFirst.mockResolvedValueOnce({id:"synthetic",companyCity:"Basel"});
    const response = await GET(request("POST",{}),ctx);
    expect(response.status).toBe(200);
    expect((await response.json()).organisation).toMatchObject({id:"synthetic",companyCity:"Basel",channelVisibilityAvailable:false,infoboardVisible:null,websiteVisible:false});
    expect(db.findFirst).toHaveBeenCalledTimes(2);
    const query = db.findFirst.mock.calls[1][0];
    expect(query.where).toEqual({tenantId:"club-a",id:"synthetic"});
    expect(query.select).not.toHaveProperty("infoboardVisible");
    expect(query.select).not.toHaveProperty("websiteVisible");
  });
  it("retains stored approval after migration without a second query", async () => {
    db.findFirst.mockResolvedValueOnce({id:"synthetic",infoboardVisible:false,websiteVisible:true});
    const response=await GET(request("POST",{}),ctx);
    expect((await response.json()).organisation).toMatchObject({channelVisibilityAvailable:true,infoboardVisible:false,websiteVisible:true});
    expect(db.findFirst).toHaveBeenCalledTimes(1);
  });
  it("does not conflate other missing columns or connectivity failures with rollout", async () => {
    for(const error of [{code:"P2022",message:"The column `SponsorOrganisation.invoiceEmail` does not exist."},{code:"P1001",message:"Database unavailable"}]){
      db.findFirst.mockRejectedValueOnce(error);
      await expect(GET(request("POST",{}),ctx)).rejects.toBe(error);
    }
    expect(db.findFirst).toHaveBeenCalledTimes(2);
  });
  it("keeps missing or cross-tenant sponsors not found in the legacy read",async()=>{
    db.findFirst.mockRejectedValueOnce({code:"P2022",meta:{modelName:"SponsorOrganisation",column:"websiteVisible"}});
    db.findFirst.mockResolvedValueOnce(null);
    expect((await GET(request("POST",{}),ctx)).status).toBe(404);
  });
});
