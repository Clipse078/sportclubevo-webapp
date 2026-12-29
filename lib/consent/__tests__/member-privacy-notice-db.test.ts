// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { client } from "../../../apps/mobile/client.js";
import { createClubImageTemplate } from "../club-image-template";
import { authorityPolicyHash } from "../authority-policy";
import { readMemberPrivacyNotice } from "../member-privacy-notice";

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
