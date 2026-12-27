import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  getEffectivePermissions: vi.fn(),
  tenant: vi.fn(),
}));

vi.mock("@/lib/db/prisma",()=>({prisma:{tenant:{findFirst:mocks.tenant}}}));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordSources: async () => { const result = await mocks.getEffectivePermissions(); return result && {denied:new Set(),legacyDomainAdmin:false,...result}; },
}));

import { resolveCommunicationAudienceCapabilities } from "@/lib/communication/audience/communication-audience-capabilities";

describe("resolveCommunicationAudienceCapabilities (R2)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tenant.mockResolvedValue({key:"club"});
  });

  it("TARGET_GROUP_MANAGEMENT — manager without communication send can see structural sources", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({
      platform: [],
      tenant: [PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE],
    });
    const caps = await resolveCommunicationAudienceCapabilities({
      tenantId: "t1",
      userId: "u1",
      context: { kind: "ORGANISATION", tenantId: "t1" },
      discoverContext: "TARGET_GROUP_MANAGEMENT",
    });
    expect(caps.orgUnits).toBe(true);
    expect(caps.teams).toBe(true);
    expect(caps.roles).toBe(true);
    expect(caps.targetGroups).toBe(false);
    expect(caps.persons).toBe(true);
    expect(caps.externalContacts).toBe(false);
  });

  it("ORGANISATION send — requires club send for visibility (unchanged)", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({
      platform: [],
      tenant: [PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE],
    });
    const caps = await resolveCommunicationAudienceCapabilities({
      tenantId: "t1",
      userId: "u1",
      context: { kind: "ORGANISATION", tenantId: "t1" },
      discoverContext: "ORGANISATION",
    });
    expect(caps.orgUnits).toBe(false);
    expect(caps.teams).toBe(false);
  });

  it("TARGET_GROUP_MANAGEMENT — explicit DENY on manage removes capabilities", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({
      platform: [],
      tenant: [],
    });
    const caps = await resolveCommunicationAudienceCapabilities({
      tenantId: "t1",
      userId: "u1",
      context: { kind: "ORGANISATION", tenantId: "t1" },
      discoverContext: "TARGET_GROUP_MANAGEMENT",
    });
    expect(caps.orgUnits).toBe(false);
  });
});

describe("current audience capability authority",()=>{
  it("denied group-manage cannot be restored by generic administration",async()=>{
    mocks.tenant.mockResolvedValue({key:"club"});
    mocks.getEffectivePermissions.mockResolvedValue({tenant:[PERMISSIONS.USERS_MANAGE_MEMBERSHIPS],platform:[],denied:new Set([PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE])});
    const caps=await resolveCommunicationAudienceCapabilities({tenantId:"t1",userId:"u1",context:{kind:"ORGANISATION",tenantId:"t1"},discoverContext:"TARGET_GROUP_MANAGEMENT"});
    expect(Object.values(caps).every(value=>!value)).toBe(true);
  });
  it("requires a fresh exact member snapshot even for an existing tenant",async()=>{
    mocks.tenant.mockResolvedValue({key:"club"});
    mocks.getEffectivePermissions.mockResolvedValue(null);
    const caps=await resolveCommunicationAudienceCapabilities({tenantId:"t1",userId:"u1",context:{kind:"ORGANISATION",tenantId:"t1"}});
    expect(Object.values(caps).every(value=>!value)).toBe(true);
  });
  it("uses the same legacy administrator fallback as club send, not a separate selector-only rule",async()=>{
    mocks.tenant.mockResolvedValue({key:"club"});
    mocks.getEffectivePermissions.mockResolvedValue({tenant:[],platform:[],legacyDomainAdmin:true});
    const caps=await resolveCommunicationAudienceCapabilities({tenantId:"t1",userId:"u1",context:{kind:"ORGANISATION",tenantId:"t1"}});
    expect(caps).toMatchObject({wholeOrganisation:true,orgUnits:true,teams:true,targetGroups:true,roles:true,persons:true,externalContacts:false});
    mocks.getEffectivePermissions.mockResolvedValue({tenant:[],platform:[],legacyDomainAdmin:true,denied:new Set([PERMISSIONS.COMMUNICATION_CLUB_SEND])});
    expect(Object.values(await resolveCommunicationAudienceCapabilities({tenantId:"t1",userId:"u1",context:{kind:"ORGANISATION",tenantId:"t1"}})).every(value=>!value)).toBe(true);
  });
});


it("group managers need separate contact authority for external address discovery",async()=>{
  mocks.tenant.mockResolvedValue({key:"club"});
  const base={tenant:[PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE,PERMISSIONS.PEOPLE_CONTACT_VIEW],platform:[]};
  const args={tenantId:"t1",userId:"u1",context:{kind:"ORGANISATION" as const,tenantId:"t1"},discoverContext:"TARGET_GROUP_MANAGEMENT" as const};
  mocks.getEffectivePermissions.mockResolvedValue(base);
  expect((await resolveCommunicationAudienceCapabilities(args)).externalContacts).toBe(true);
  mocks.getEffectivePermissions.mockResolvedValue({...base,denied:new Set([PERMISSIONS.PEOPLE_CONTACT_VIEW])});
  expect(await resolveCommunicationAudienceCapabilities(args)).toMatchObject({persons:true,externalContacts:false});
});
