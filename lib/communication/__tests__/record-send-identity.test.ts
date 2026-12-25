import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isCurrentRecordSender, resolveVerifiedRecordSender } from "@/lib/communication/record-send-identity";

const mocks = vi.hoisted(() => ({ resolve:vi.fn(), defaults:vi.fn() }));
vi.mock("@/lib/communication/email-sender-service",()=>({resolveTenantEmailSender:mocks.resolve}));
const club = {senderIdentityId:"club-sender",providerStatus:"VERIFIED",source:"TENANT",displayName:"Club",emailAddress:"club@example.test",formattedFrom:"Club <club@example.test>"};
const row = {id:club.senderIdentityId,tenantId:"club-a",scopeKind:"TENANT_WIDE",displayName:club.displayName,emailAddress:club.emailAddress};
const db = {tenantCommunicationSenderIdentity:{findMany:mocks.defaults}} as unknown as Prisma.TransactionClient;
describe("record-native sender identity review and mutation boundary",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocks.resolve.mockResolvedValue(club);
    mocks.defaults.mockResolvedValue([row]);
  });
  it("accepts only a verified canonical tenant sender and checks the explicit current default",async()=>{
    const sender=await resolveVerifiedRecordSender("club-a");
    expect(sender).toEqual({senderIdentityId:club.senderIdentityId,displayName:club.displayName,emailAddress:club.emailAddress,formattedFrom:club.formattedFrom});
    expect(mocks.resolve).toHaveBeenCalledExactlyOnceWith("club-a");
    expect(await isCurrentRecordSender(db,"club-a",sender)).toBe(true);
    expect(mocks.defaults).toHaveBeenCalledExactlyOnceWith({where:{tenantId:"club-a",status:"ACTIVE",isDefault:true},take:2,
      select:{id:true,tenantId:true,scopeKind:true,displayName:true,emailAddress:true}});
    expect(mocks.resolve).toHaveBeenCalledTimes(1); // no provider-backed recheck inside transaction
  });
  it.each([
    {source:"PLATFORM"}, {senderIdentityId:null}, {providerStatus:"UNKNOWN"},{providerStatus:"NOT_VERIFIED"},
    {displayName:"Other, Club",formattedFrom:"Other, Club <club@example.test>"},
    {displayName:"sce2-"+"a".repeat(48),formattedFrom:"sce2-"+"a".repeat(48)+" <club@example.test>"},
    {displayName:"Club\nBcc:"}, {emailAddress:"bad@example.test\n"}, {formattedFrom:"another@example.test"},
  ])("refuses fallback, invalid or nonverified sender %o", async changed=>{
    mocks.resolve.mockResolvedValueOnce({...club,...changed});
    await expect(resolveVerifiedRecordSender("club-a")).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(mocks.defaults).not.toHaveBeenCalled();
  });
  it("rejects a missing, archived, ambiguous, cross-tenant, scoped or changed default",async()=>{
    const sender=await resolveVerifiedRecordSender("club-a");
    for(const rows of [[],[row,row],[{...row,tenantId:"club-b"}],[{...row,scopeKind:"ORG_UNIT"}],[{...row,id:"new"}],
      [{...row,displayName:"Other Club"}],[{...row,emailAddress:"new@example.test"}]]) {
      mocks.defaults.mockResolvedValueOnce(rows);
      expect(await isCurrentRecordSender(db,"club-a",sender)).toBe(false);
    }
  });
  it("propagates DB failure and cannot claim on stale configuration",async()=>{
    const sender=await resolveVerifiedRecordSender("club-a");
    mocks.defaults.mockRejectedValueOnce(new Error("unavailable"));
    await expect(isCurrentRecordSender(db,"club-a",sender)).rejects.toThrow("unavailable");
  });
});

it("pins the explicit platform sender to one tenant, deployment and mailbox",async()=>{
  const {usesSponsorPlatformSender}=await import("../record-send-identity");
  try {
    vi.stubEnv("SCE_SPONSOR_PLATFORM_TENANT","club-a");
    vi.stubEnv("SCE_SPONSOR_DELIVERY_TENANT","club-a,club-b");
    vi.stubEnv("SCE_SPONSOR_DELIVERY_ENV","preview");
    vi.stubEnv("VERCEL_ENV","preview");
    vi.stubEnv("EMAIL_FROM","SportClubEvo <noreply@mail.sportclubevo.com>");
    vi.stubEnv("SCE_SPONSOR_TEST_RECIPIENT","");
    expect(usesSponsorPlatformSender("club-a")).toBe(false);
    vi.stubEnv("SCE_SPONSOR_TEST_RECIPIENT","test@example.test");
    expect(usesSponsorPlatformSender("club-a")).toBe(true);
    expect(usesSponsorPlatformSender("club-b")).toBe(false);
    vi.stubEnv("EMAIL_FROM","Other <other@example.test>");
    expect(usesSponsorPlatformSender("club-a")).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});

it("separates tenants and modules and rejects unsafe or ambiguous aliases",async()=>{
  const {moduleIdentity}=await import("../platform-module-identity");
  const t={id:"a",key:"fc-test",name:"FC Test"};
  const sender=moduleIdentity(t,"sponsoring")!;
  expect(sender.formattedFrom).toBe("FC Test | Sponsoring <fc-test.sponsoring@mail.sportclubevo.com>");
  expect(moduleIdentity(t,"warteliste")?.emailAddress).not.toBe(sender.emailAddress);
  expect(moduleIdentity({...t,id:"b"},"sponsoring")?.senderIdentityId).not.toBe(sender.senderIdentityId);
  for(const key of ["FC-Test","a.b","a+b","-a","a".repeat(55)]) expect(moduleIdentity({...t,key},"sponsoring")).toBeNull();
  for(const name of ["","A\nB","A\u202eB","<evil>"]) expect(moduleIdentity({...t,name},"sponsoring")).toBeNull();
});
