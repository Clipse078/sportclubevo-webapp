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
