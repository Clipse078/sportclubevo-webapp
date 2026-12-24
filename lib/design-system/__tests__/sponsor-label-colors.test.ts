import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  collectSponsorLabelColors, getSponsorLabelColor, normalizeSponsorLabelColorChanges,
  SPONSOR_LABEL_PALETTE, sponsorLabelKey,
} from "@/lib/sponsoring/sponsor-labels";

const db = vi.hoisted(() => ({
  findFirst: vi.fn(), update: vi.fn(), findMany: vi.fn(),
  txUpdate: vi.fn(), upsert: vi.fn(), transaction: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  sponsorOrganisation: { findFirst: db.findFirst, update: db.update },
  sponsorLabelColor: { findMany: db.findMany },
  $transaction: db.transaction,
}}));
const access = vi.hoisted(() => ({ manage: vi.fn(), view: vi.fn() }));
vi.mock("@/lib/sponsoring/sponsor-api-access", () => ({
  requireSponsorApiManage: access.manage, requireSponsorApiView: access.view,
}));
import {
  listSponsorLabelColorsForTenant, updateSponsorOrganisation,
} from "@/lib/sponsoring/sponsor-organisation-service";
import { PATCH } from "@/app/api/sponsoring/organisations/[id]/route";
import { NextRequest } from "next/server";

beforeEach(() => {
  vi.resetAllMocks();
  db.findFirst.mockResolvedValue({ id: "s1" });
  db.update.mockResolvedValue({ id: "s1" });
  db.txUpdate.mockResolvedValue({ id: "s1", labels: ["Cup A", "Partner"] });
  db.transaction.mockImplementation(async execute => execute({
    sponsorOrganisation: { update: db.txUpdate }, sponsorLabelColor: { upsert: db.upsert },
  }));
});

describe("tenant-local sponsor color preferences", () => {
  it("keeps neutral defaults and accepts only the defined palette", () => {
    const colors = collectSponsorLabelColors([
      { labelKey: "cup a", color: "blue" }, { labelKey: "partner", color: "red" },
      { labelKey: "bad", color: "constructor" },
    ]);
    expect(getSponsorLabelColor(colors, " CUP A ")).toBe("blue");
    expect(getSponsorLabelColor(colors, "Partner")).toBe("neutral");
    expect(getSponsorLabelColor({}, "constructor")).toBe("neutral");
    expect(Object.keys(SPONSOR_LABEL_PALETTE)).toHaveLength(8);
  });
  it("only accepts unique assigned labels, bounded valid colors and a reset", () => {
    expect(normalizeSponsorLabelColorChanges([{label: " CUP A ", color: "neutral"}], ["Cup A"]))
      .toEqual([{ labelKey: sponsorLabelKey("Cup A"), color: "neutral" }]);
    for (const input of [
      null, {}, [{label:"Cup B",color:"blue"}], [{label:"Cup A",color:"url(https://evil.invalid)"}],
      [{label:"Cup A",color:"constructor"}], [{label:"Cup A",color:"blue"},{label:"cup a",color:"green"}],
      Array(31).fill({label:"Cup A",color:"blue"}),
    ]) expect(() => normalizeSponsorLabelColorChanges(input, ["Cup A"])).toThrow();
  });
  it("loads the tenant map once with tenant-scoped where", async () => {
    db.findMany.mockResolvedValue([{ labelKey: "partner", color: "teal" }]);
    expect(await listSponsorLabelColorsForTenant("club-a")).toEqual({ partner: "teal" });
    expect(db.findMany).toHaveBeenCalledExactlyOnceWith({ where: {tenantId:"club-a"}, select: {labelKey:true,color:true} });
  });
  it("updates only explicit changes using the tenant and the final assigned labels", async () => {
    await updateSponsorOrganisation({tenantId:"club-a",organisationId:"s1",labelColorChanges:[{label:"Cup A",color:"purple"}]});
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(db.txUpdate).toHaveBeenCalledWith(expect.objectContaining({where:{id:"s1",tenantId:"club-a"}}));
    expect(db.upsert).toHaveBeenCalledExactlyOnceWith({
      where:{tenantId_labelKey:{tenantId:"club-a",labelKey:"cup a"}},
      create:{tenantId:"club-a",labelKey:"cup a",color:"purple"}, update:{color:"purple"},
    });
    await expect(updateSponsorOrganisation({tenantId:"club-a",organisationId:"s1",labelColorChanges:[{label:"Other",color:"green"}]})).rejects.toThrow();
    expect(db.upsert).toHaveBeenCalledTimes(1);
  });
  it("preserves colors on ordinary saves and does not write for a different tenant", async () => {
    await updateSponsorOrganisation({tenantId:"club-a",organisationId:"s1",name:"New name"});
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.upsert).not.toHaveBeenCalled();
    db.findFirst.mockResolvedValueOnce(null);
    expect(await updateSponsorOrganisation({tenantId:"club-b",organisationId:"s1",labelColorChanges:[{label:"Cup A",color:"blue"}]})).toBeNull();
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it("rejects denied users and never accepts a tenant override from the PATCH body", async () => {
    const request = () => new NextRequest("https://example.invalid/api/sponsoring/organisations/s1", {
      method:"PATCH", headers:{"content-type":"application/json"}, body:JSON.stringify({
        tenantId:"club-b", labelColorChanges:[{label:"Partner",color:"teal"}],
      }),
    });
    access.manage.mockResolvedValueOnce({ok:false,response:new Response(null,{status:403})});
    expect((await PATCH(request(),{params:Promise.resolve({id:"s1"})})).status).toBe(403);
    expect(db.findFirst).not.toHaveBeenCalled();
    access.manage.mockResolvedValueOnce({ok:true,ctx:{tenantId:"club-a"}});
    expect((await PATCH(request(),{params:Promise.resolve({id:"s1"})})).status).toBe(200);
    expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId_labelKey:{tenantId:"club-a",labelKey:"partner"}}}));
  });
});
