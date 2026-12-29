// @vitest-environment node
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { client } from "../../../apps/mobile/client.js";
import { GET } from "@/app/api/mobile/privacy/route";
import { getDatabaseFingerprintFromEffectivePrismaSource } from "@/lib/server/runtime-identity";
import { createClubImageTemplate } from "../club-image-template";
import { authorityPolicyHash } from "../authority-policy";
import { readMemberPrivacyNotice } from "../member-privacy-notice";

const sessionMock = vi.hoisted(() => vi.fn());
vi.mock("@/auth", () => ({ auth: sessionMock }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  expect(fixture.applied).toBeGreaterThan(300);
  console.log("Replayed migrations", fixture.applied);
}, 120000);
afterAll(async () => { if (fixture) await fixture.close(); });
afterEach(() => { vi.unstubAllEnvs(); sessionMock.mockReset(); });

async function seed(suffix: string, date = new Date("2026-10-01T12:00:00Z")) {
  const db = fixture.db;
  const club = { id: "club-"+suffix, key: "club-"+suffix, name: "Synthetic club" };
  const user = { id: "account-"+suffix, activeTenantId: club.id, activeMembershipId: "member-"+suffix };
  await db.tenant.create({ data: club });
  await db.user.create({ data: { id: user.id, email: suffix+"@fixture.invalid", firstName:"Synthetic", lastName:"Member", passwordHash:"fixture" } });
  await db.tenantMembership.create({ data: { id:user.activeMembershipId, tenantId:club.id, userId:user.id, isActive:true } });
  const approver = "approver-"+suffix;
  await db.person.create({ data: { id:approver, tenantId:club.id, firstName:"Synthetic", lastName:"Approver" } });
  const templateVersionId = "template-"+suffix, policyVersionId = "policy-"+suffix;
  const media = createClubImageTemplate({ tenantId:club.id, versionId:templateVersionId }, {
    clubName:club.name, controller:"Fixture club", privacyNotice:"Synthetic policy text", withdrawalInstructions:"Contact", officialChannels:"Web",
  });
  const authority = {
    locale:"de-CH", title:"Title", privacyNotice:"Synthetic authority text", emailNotice:"Email",
    selfDeclaration:"Self", guardianDeclaration:"Guardian", intentDeclaration:"Intent", reviewNotice:"Review",
    allowSelfDeclarations:true, allowGuardianDeclarations:true,
  };
  const approval = { status:"APPROVED", approvedAt:date, approvedByPersonId:approver };
  const template = { id:templateVersionId, tenantId:club.id, locale:"de-CH", wordingJson:media.wording, wordingHash:media.wordingHash, status:"DRAFT" };
  const policy = { id:policyVersionId, tenantId:club.id, locale:"de-CH", wordingJson:authority, wordingHash:authorityPolicyHash(authority), status:"DRAFT" };
  // Exercise the actual migration-protected lifecycle rather than inserting fake APPROVED rows.
  await db.personConsentTemplateVersion.create({ data:template });
  await db.personConsentTemplateVersion.update({ where:{id:template.id}, data:approval });
  await db.personConsentAuthorityPolicyVersion.create({ data:policy });
  await db.personConsentAuthorityPolicyVersion.update({ where:{id:policy.id}, data:approval });
  const scope = { tenantId:club.id, templateVersionId, templateWordingHash:template.wordingHash, policyVersionId, policyWordingHash:policy.wordingHash };
  return { club,user,template,policy,scope,approval };
}
type Seed = Awaited<ReturnType<typeof seed>>;

function setupRoute({club,user,scope}:Seed) {
  const {templateVersionId,templateWordingHash,policyVersionId,policyWordingHash}=scope;
  const pins={templateVersionId,templateWordingHash,policyVersionId,policyWordingHash}; // canonical registry is keyed by tenant ID
  const environment = {
    NODE_ENV:"production", VERCEL_ENV:"production", VERCEL_TARGET_ENV:"production",
    APP_ENV:"stage", SCE_DATA_ENVIRONMENT:"STAGE", DATABASE_URL:"postgresql://fixture:fixture@fixture.invalid/unused",
    SCE_MOBILE_PRIVACY_READ_ENABLED:"true", SCE_CONSENT_LIVE_ENABLED:"false", SCE_CONSENT_LIVE_DELIVERY_ENABLED:"false",
    SCE_CONSENT_LIVE_TENANTS:JSON.stringify({[club.id]:{...pins, origin:"https://fixture.invalid", approvalReference:"Synthetic migration fixture"}}),
  };
  for (const [key,value] of Object.entries(environment)) vi.stubEnv(key,value);
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT",getDatabaseFingerprintFromEffectivePrismaSource(process.env)!);
  sessionMock.mockResolvedValue({user});
}
const request=()=>new Request("https://fixture.invalid/api/mobile/privacy");

it("serves only the approved member projection under the migrated schema",async()=>{
  const data=await seed("read");
  setupRoute(data);
  const api=client(async input=>String(input).endsWith("/api/auth/session")
    ? Response.json({user:{...data.user,availableTenants:[data.club]}})
    : GET(request()));
  const notice=await api.privacy({id:data.user.id,membership:data.user.activeMembershipId,club:data.club});
  expect(notice).toEqual({controller:"Fixture club",privacyNotice:"Synthetic policy text",
    authorityNotice:"Synthetic authority text",withdrawal:"Contact",locale:"de-CH",approvedAt:"2026-10-01T12:00:00.000Z"});
  expect(await fixture.db.personConsentDecision.count()).toBe(0);
  expect(await fixture.db.personConsentReceipt.count()).toBe(0);
});

it("real SQL rejects direct approved inserts, rewriting and deletion; retirement withholds the notice",async()=>{
  const data=await seed("history");
  const db=fixture.db;
  await expect(db.personConsentTemplateVersion.create({data:{...data.template,id:"illegal-direct",...data.approval}})).rejects.toThrow();
  await expect(db.personConsentAuthorityPolicyVersion.update({where:{id:data.policy.id},data:{wordingHash:"0".repeat(64)}})).rejects.toThrow();
  await expect(db.personConsentTemplateVersion.delete({where:{id:data.template.id}})).rejects.toThrow();
  expect((await readMemberPrivacyNotice(db,data.user,data.scope)).status).toBe(200);
  await db.personConsentTemplateVersion.update({where:{id:data.template.id},data:{status:"RETIRED"}});
  setupRoute(data);
  const result=await GET(request());
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({tenantId:data.club.id,userId:data.user.id,membership:data.user.activeMembershipId,notice:null});
});

it("isolates another club and refuses revoked exact membership",async()=>{
  const a=await seed("first"),b=await seed("second");
  setupRoute(a);
  sessionMock.mockResolvedValue({user:b.user});
  expect((await (await GET(request())).json()).notice).toBeNull();
  sessionMock.mockResolvedValue({user:a.user});
  await fixture.db.tenantMembership.update({where:{id:a.user.activeMembershipId},data:{isActive:false}});
  expect((await GET(request())).status).toBe(403);
});

it("blocks a notice with a future approval even if SQL accepts the transition",async()=>{
  const data=await seed("future",new Date("2999-01-01T00:00:00Z"));
  setupRoute(data);
  const result=await GET(request());
  expect(result.status).toBe(200);
  expect((await result.json()).notice).toBeNull();
});

it("withholds two approved policies rather than guessing the newest",async()=>{
  const data=await seed("ambiguous");
  const db=fixture.db, id="other-policy";
  await db.personConsentAuthorityPolicyVersion.create({data:{...data.policy,id}});
  await db.personConsentAuthorityPolicyVersion.update({where:{id},data:data.approval});
  setupRoute(data);
  expect((await (await GET(request())).json()).notice).toBeNull();
});
