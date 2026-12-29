// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { client } from "../../../apps/mobile/client.js";
import { createClubImageTemplate } from "../club-image-template";
import { authorityPolicyHash } from "../authority-policy";
import { readMemberPrivacyNotice } from "../member-privacy-notice";
import { GET } from "@/app/api/mobile/privacy/route";
import { getDatabaseFingerprintFromEffectivePrismaSource } from "@/lib/server/runtime-identity";

const sessionMock = vi.hoisted(() => vi.fn());
vi.mock("@/auth", () => ({ auth: sessionMock }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));


const club = { id: "club", name: "Testverein", key: "test" };
const user = { id: "member", activeMembershipId: "membership", activeTenantId: club.id };
const media = createClubImageTemplate({ tenantId: club.id, versionId: "template" }, {
  clubName: club.name, controller: "Testverein", privacyNotice: "Datenschutz",
  withdrawalInstructions: "Kontakt", officialChannels: "Web",
});
const wording = {
  locale: "de-CH", privacyNotice: "Vertretung", title: "Titel", emailNotice: "Mail",
  selfDeclaration: "Selbst", guardianDeclaration: "Eltern", intentDeclaration: "Ziel",
  reviewNotice: "Prüfung", allowSelfDeclarations: true, allowGuardianDeclarations: true,
};
const scope = {
  tenantId: club.id, templateVersionId: "template", templateWordingHash: media.wordingHash,
  policyVersionId: "policy", policyWordingHash: authorityPolicyHash(wording),
};
const approval = {
  tenantId: club.id, status: "APPROVED", locale: "de-CH", approvedByPersonId: "private",
  approvedAt: new Date("2026-10-01T12:00:00Z"),
};
const template = {
  ...approval, id: "template", wordingJson: media.wording, wordingHash: media.wordingHash,
};
const policy = {
  ...approval, id: "policy", wordingJson: wording, wordingHash: scope.policyWordingHash,
  approvedAt: new Date("2026-10-02T12:00:00Z"),
};
const expected = {
  controller: "Testverein", privacyNotice: "Datenschutz", withdrawal: "Kontakt",
  authorityNotice: "Vertretung", locale: "de-CH", approvedAt: policy.approvedAt.toISOString(),
};
const unavailable = {
  status: 200,
  body: { tenantId: club.id, userId: user.id, membership: user.activeMembershipId, notice: null },
};
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  await db.tenant.createMany({ data: [club, { id: "other", name: "Other", key: "other" }] });
  await db.user.create({ data: {
    id: "member", email: "member@fixture.invalid", firstName: "Synthetic", lastName: "User", passwordHash: "fixture",
  } });
  await db.tenantMembership.createMany({ data: [
    { id: "membership", userId: user.id, tenantId: club.id, isActive: true },
    { id: "second", userId: user.id, tenantId: "other", isActive: true },
  ] });
  await db.person.create({ data: {
    id: "private", tenantId: club.id, firstName: "Synthetic", lastName: "Approver",
  } });
}, 60000);

afterAll(async () => { if (fixture) await fixture.close(); });
afterEach(() => { vi.unstubAllEnvs(); sessionMock.mockReset(); });
beforeEach(async () => {
  const db = fixture.db;
  await db.tenantMembership.updateMany({ data: { isActive: true } });
  await db.user.updateMany({ data: { isActive: true } });
  await db.personConsentTemplateVersion.deleteMany();
  await db.personConsentAuthorityPolicyVersion.deleteMany();
  await db.personConsentTemplateVersion.create({ data: template });
  await db.personConsentAuthorityPolicyVersion.create({ data: policy });
});

it("returns only the approved member fields through the actual client with simulated transport", async () => {
  const result = await readMemberPrivacyNotice(fixture.db, user, scope);
  expect(result).toEqual({ ...unavailable, body: { ...unavailable.body, notice: expected } });
  if (result.status !== 200) throw Error("Missing notice");
  const mobile = client(async input => {
    const url = String(input);
    if (url.endsWith("/api/auth/session")) return Response.json({ user: { ...user, availableTenants: [club] } });
    expect(url.endsWith("/api/mobile/privacy")).toBe(true);
    return Response.json(result.body);
  });
  expect(await mobile.privacy({ id: user.id, membership: user.activeMembershipId, club })).toEqual(expected);
});

it("denies signed-out clients", async () => {
  expect(await readMemberPrivacyNotice(fixture.db, null, scope)).toEqual({ status: 401 });
});

it.each([
  { actorUserId: "admin" }, { effectiveUserId: "admin" }, { isImpersonating: true },
  { activeMembershipId: "second" }, { activeTenantId: "other" }, { activeMembershipId: "" },
])("rejects substituted identity or mismatched membership %j", async override => {
  expect(await readMemberPrivacyNotice(fixture.db, { ...user, ...override }, scope)).toEqual({ status: 403 });
});

it("denies disabled accounts even with a live membership", async () => {
  await fixture.db.user.updateMany({ data: { isActive: false } });
  expect(await readMemberPrivacyNotice(fixture.db, user, scope)).toEqual({ status: 403 });
});

it.each([
  null, { ...scope, tenantId: "other" }, { ...scope, templateVersionId: "different" },
  { ...scope, policyVersionId: "different" }, { ...scope, templateWordingHash: "0".repeat(64) },
  { ...scope, policyWordingHash: "1".repeat(64) },
])("withholds unconfigured or mismatched versions %#", async pin => {
  expect(await readMemberPrivacyNotice(fixture.db, user, pin)).toEqual(unavailable);
});

it.each([
  { approvedAt: null }, { approvedByPersonId: null }, { locale: "fr" },
  { status: "RETIRED" }, { wordingJson: { ...wording, privacyNotice: "Changed" } },
])("does not expose incomplete or altered wording %#", async change => {
  await fixture.db.personConsentAuthorityPolicyVersion.updateMany({ data: change });
  expect(await readMemberPrivacyNotice(fixture.db, user, scope)).toEqual(unavailable);
});

it("withholds ambiguous approvals even when one policy matches", async () => {
  await fixture.db.personConsentTemplateVersion.create({ data: { ...template, id: "duplicate" } });
  expect(await readMemberPrivacyNotice(fixture.db, user, scope)).toEqual(unavailable);
});

it("does not transfer a notice to a second club for the same account", async () => {
  const other = { ...user, activeTenantId: "other", activeMembershipId: "second" };
  expect(await readMemberPrivacyNotice(fixture.db, other, scope)).toEqual({
    status: 200, body: { ...unavailable.body, tenantId: "other", membership: "second" },
  });
});

// Simulate a committed change after the repeatable-read snapshot, before disclosure.
function afterSnapshot(change: () => Promise<unknown>) {
  return new Proxy(fixture.db, {
    get(db, property) {
      if (property !== "$transaction") return Reflect.get(db, property);
      return async (...args: unknown[]) => {
        const snapshot = await Reflect.apply(db.$transaction, db, args);
        await change();
        return snapshot;
      };
    },
  });
}

it("denies a membership revoked while the policies load", async () => {
  const db = afterSnapshot(() => fixture.db.tenantMembership.updateMany({ data: { isActive: false } }));
  expect(await readMemberPrivacyNotice(db, user, scope)).toEqual({ status: 403 });
});

it("withholds an approval retired while the policies load", async () => {
  const db = afterSnapshot(() => fixture.db.personConsentAuthorityPolicyVersion.updateMany({ data: { status: "RETIRED" } }));
  expect(await readMemberPrivacyNotice(db, user, scope)).toEqual(unavailable);
});

it("withholds wording changed after inspection even if the stored hash is stale", async () => {
  const db = afterSnapshot(() => fixture.db.personConsentTemplateVersion.updateMany({
    data: { wordingJson: { ...media.wording, privacyNotice: "Replacement" } },
  }));
  expect(await readMemberPrivacyNotice(db, user, scope)).toEqual(unavailable);
});

it("withholds an approval that becomes ambiguous after inspection", async () => {
  const db = afterSnapshot(() => fixture.db.personConsentAuthorityPolicyVersion.create({
    data: { ...policy, id: "additional" },
  }));
  expect(await readMemberPrivacyNotice(db, user, scope)).toEqual(unavailable);
});

it("withholds a future approval", async () => {
  await fixture.db.personConsentTemplateVersion.updateMany({ data: { approvedAt: new Date("2999-01-01T00:00:00Z") } });
  expect(await readMemberPrivacyNotice(fixture.db, user, scope)).toEqual(unavailable);
});

it("rechecks revocation even if the requested policy is unavailable", async () => {
  const db = afterSnapshot(() => fixture.db.tenantMembership.updateMany({ data: { isActive: false } }));
  expect(await readMemberPrivacyNotice(db, user, { ...scope, templateVersionId: "not-current" })).toEqual({ status: 403 });
});

function configuredRoute() {
  // Synthetic environment values only. The route's Prisma delegate is the
  // disposable fixture, never the URL named for the fingerprint check.
  const env = {
    NODE_ENV: "production", VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production",
    APP_ENV: "stage", SCE_DATA_ENVIRONMENT: "STAGE",
    DATABASE_URL: "postgresql://fixture:fixture@fixture.invalid/unused",
    SCE_MOBILE_PRIVACY_READ_ENABLED: "true",
    SCE_CONSENT_LIVE_TENANTS: JSON.stringify({ [club.id]: {
      origin: "https://fixture.invalid", approvalReference: "Synthetic fixture only",
      templateVersionId: scope.templateVersionId, templateWordingHash: scope.templateWordingHash,
      policyVersionId: scope.policyVersionId, policyWordingHash: scope.policyWordingHash,
    } }),
    SCE_CONSENT_LIVE_ENABLED: "false", SCE_CONSENT_LIVE_DELIVERY_ENABLED: "false",
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", getDatabaseFingerprintFromEffectivePrismaSource(process.env)!);
  sessionMock.mockResolvedValue({ user });
}
const request = (path = "", headers: HeadersInit = {}) =>
  new Request("https://fixture.invalid/api/mobile/privacy" + path, { headers });

it("the installed native client reads the real route without collection, delivery or consent writes", async () => {
  configuredRoute();
  const db = fixture.db;
  const before = await Promise.all([db.personConsentDecision.count(), db.personConsentReceipt.count(), db.personConsentAuthorityEvidence.count()]);
  const mobile = client(async input => {
    const url = String(input);
    if (url.endsWith("/api/auth/session")) return Response.json({ user: { ...user, availableTenants: [club] } });
    expect(url.endsWith("/api/mobile/privacy")).toBe(true);
    const result = await GET(request());
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(result.headers.get("vary")).toBe("Cookie");
    return result;
  });
  expect(await mobile.privacy({ id: user.id, membership: user.activeMembershipId, club })).toEqual(expected);
  expect(await Promise.all([db.personConsentDecision.count(), db.personConsentReceipt.count(), db.personConsentAuthorityEvidence.count()])).toEqual(before);
});

it.each([
  ["SCE_MOBILE_PRIVACY_READ_ENABLED","false"], ["SCE_MOBILE_PRIVACY_READ_ENABLED",undefined],
  ["VERCEL_ENV","preview"], ["VERCEL_TARGET_ENV","custom"], ["APP_ENV","prod"], ["APP_ENV",undefined],
  ["SCE_DATA_ENVIRONMENT","PRODUCTION"], ["SCE_DATA_DATABASE_FINGERPRINT","other"],
])("denies before session resolution when %s is %s", async (name, value) => {
  configuredRoute();
  vi.stubEnv(name, value);
  const result = await GET(request());
  expect(result.status).toBe(404);
  expect(result.headers.get("cache-control")).toContain("no-store");
  expect(sessionMock).not.toHaveBeenCalled();
});

it("does not accept caller-supplied version IDs or a cross-site web request", async () => {
  configuredRoute();
  expect((await GET(request("?tenantId=other&policyVersionId=policy"))).status).toBe(400);
  expect((await GET(request("", { "sec-fetch-site": "cross-site" }))).status).toBe(403);
  expect(sessionMock).not.toHaveBeenCalled();
});

it.each([
  [null,401], [{...user,isImpersonating:true},403],
  [{...user,actorUserId:"admin"},403], [{...user,activeMembershipId:"second"},403],
])("denies absent, substituted, or mismatched exact membership", async (actor, status) => {
  configuredRoute();
  sessionMock.mockResolvedValue(actor ? { user: actor } : null);
  const result = await GET(request());
  expect(result.status).toBe(status);
  expect(await result.json()).toEqual({ error: status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN" });
});

it("does not show another club's approval or an inactive member", async () => {
  configuredRoute();
  sessionMock.mockResolvedValue({ user: { ...user, activeTenantId: "other", activeMembershipId: "second" } });
  const other = await GET(request());
  expect(other.status).toBe(200);
  expect(await other.json()).toEqual({ tenantId: "other", userId: user.id, membership: "second", notice: null });
  await fixture.db.tenantMembership.updateMany({ data: { isActive: false } });
  expect((await GET(request())).status).toBe(403);
});

it("fails closed for duplicate configuration, retired or altered wording", async () => {
  configuredRoute();
  const original = process.env.SCE_CONSENT_LIVE_TENANTS!;
  vi.stubEnv("SCE_CONSENT_LIVE_TENANTS", original.slice(0,-1) + "," + original.slice(1));
  const invalid = await GET(request());
  expect(invalid.status).toBe(200);
  expect(await invalid.json()).toEqual(unavailable.body);
  vi.stubEnv("SCE_CONSENT_LIVE_TENANTS", original);
  await fixture.db.personConsentTemplateVersion.updateMany({ data: { status: "RETIRED" } });
  expect(await (await GET(request())).json()).toEqual(unavailable.body);
  await fixture.db.personConsentTemplateVersion.updateMany({ data: { status: "APPROVED", wordingHash: "0".repeat(64) } });
  expect(await (await GET(request())).json()).toEqual(unavailable.body);
});
