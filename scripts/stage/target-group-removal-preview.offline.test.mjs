// Synthetic real Prisma / disposable PGlite, preview ONLY. No deletion call.
import { beforeAll, afterAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { getTargetGroupDeletionImpact } from "../../lib/org/target-group-delete-service";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";
let fixture, db;
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({get prisma(){return db;}}));

const tenantId = "fiction", foreign = "fiction-foreign";
const userId = "reviewer", ordinary = "reader", platform = "platform", disabled = "disabled";
const input = (targetGroupId, actor = userId) => ({ tenantId, userId: actor, targetGroupId });
const spec = id => ({ composition: "UNION", components: [{ structural: { wholeOrganisation: true }, savedTargetGroupIds: [id, "other-id"] }] });
const version = "2026-12-27T00:00:00.000Z";
beforeAll(async () => {
  fixture = await accessDatabase(); db = fixture.db;
  await db.tenant.createMany({ data: [tenantId, foreign].map(id => ({ id, key: id, name: id })) });
  await db.user.createMany({ data: [userId, ordinary, platform, disabled].map(id => ({
    id, email: id+"@example.invalid", firstName: "Synthetic", lastName: "Only", passwordHash: "!",
  })) });
  await db.tenantMembership.createMany({ data: [
    { tenantId, userId }, { tenantId, userId: ordinary }, { tenantId, userId: disabled, isActive: false },
  ] });
  await db.permission.create({ data: { id: P.ORG_DELETE, key: P.ORG_DELETE, name: "Synthetic delete", module: "ORG", scope: "TENANT", grantableByAdmin: true } });
  await db.role.createMany({ data: [
    { id: "delete-role", key: "delete-role", name: "Synthetic delete", scope: "TENANT", tenantId },
    { id: "global-delete-role", key: "super_admin", name: "Synthetic platform", scope: "PLATFORM" },
  ] });
  await db.rolePermission.createMany({ data: ["delete-role", "global-delete-role"].map(roleId => ({ roleId, permissionId: P.ORG_DELETE })) });
  await db.userRole.createMany({ data: [
    { roleId: "delete-role", userId, tenantId }, { roleId: "delete-role", userId: disabled, tenantId },
    { roleId: "global-delete-role", userId: platform },
  ] });
  await db.targetGroup.createMany({ data: [
    ...["free", "campaign", "template", "nested", "registration", "foreign-linked", "waiting", "advanced", "active"].map(id => ({ id, tenantId, status: id === "active" ? "ACTIVE" : "ARCHIVED", key: id, name: "Synthetic "+id, updatedAt: new Date(version) })),
    { id: "global", key: "global", name: "Synthetic global" },
    { id: "foreign", tenantId: foreign, key: "foreign", name: "Synthetic foreign" },
    { id: "parent", tenantId, key: "parent", name: "Synthetic parent", ruleJson: { schemaVersion: 2, audience: spec("nested"), resolverClause: null } },
  ] });
  await db.targetGroup.update({ where: { id: "advanced" }, data: {
    ruleJson: { schemaVersion: 2, audience: { composition: "UNION", components: [{ sponsor: { allActiveSponsors: true } }] }, resolverClause: null },
  } });
  const thread = await db.platformCommunicationConversation.create({ data: { tenantId, contextKind: "ORGANISATION", conversationKind: "DIRECT_THREAD", namedThreadSlug: "fiction-private" } });
  await db.platformCommunication.create({ data: {
    tenantId, conversationId: thread.id, kind: "MESSAGE", status: "ARCHIVED",
    contextRef: { kind: "ORGANISATION", tenantId }, bodyText: "Synthetic private", audienceSpecJson: spec("campaign"),
  } });
  await db.platformCommunicationTemplate.create({ data: {
    tenantId, kind: "CAMPAIGN", name: "Synthetic template", bodyText: "Synthetic", audienceSpecJson: spec("template"), archivedAt: new Date(),
  } });
  await db.registration.createMany({ data: [
    { id: "reg-a", tenantId, type: "SPIELERANMELDUNG", firstName: "Synthetic", lastName: "Only", email: "first@example.invalid", targetGroupId: "registration" },
    { id: "reg-b", tenantId: foreign, type: "SPIELERANMELDUNG", firstName: "Synthetic", lastName: "Other", email: "second@example.invalid", targetGroupId: "foreign-linked" },
    { id: "reg-c", tenantId, type: "SPIELERANMELDUNG", firstName: "Synthetic", lastName: "Waiting", email: "third@example.invalid" },
  ] });
  await db.waitingListEntry.create({ data: { tenantId, registrationId: "reg-c", scopeType: "TARGET_GROUP", targetGroupId: "waiting" } });
});
afterAll(async () => fixture?.close());

test("only explicit, live deletion authority and exact tenant group may get revision", async () => {
  expect(await getTargetGroupDeletionImpact(input("free"))).toEqual({ version });
  for (const id of ["global","foreign","advanced"]) await expect(getTargetGroupDeletionImpact(input(id))).rejects.toMatchObject({ status: 404 });
  for (const actor of [ordinary,disabled]) await expect(getTargetGroupDeletionImpact(input("free",actor))).rejects.toMatchObject({ status: 403 });
  expect(await getTargetGroupDeletionImpact(input("free",platform))).toEqual({ version });
});

test("archived communications/templates, nested references and foreign relational inconsistencies prevent removal without disclosure", async () => {
  for (const id of ["campaign","template","nested","registration","foreign-linked","waiting","active"]) {
    await expect(getTargetGroupDeletionImpact(input(id))).rejects.toMatchObject({
      status: 409, message: "Zielgruppe kann nicht endgültig entfernt werden. Bitte archivieren.",
    });
  }
  expect(await db.targetGroup.count()).toBe(12);
  expect(await db.auditLog.count()).toBe(0);
});

test("explicit DENY suppresses both direct and platform delete grants on the next check", async () => {
  await db.userPermissionOverride.createMany({ data: [userId, platform].map(actor=>({
    tenantId, userId: actor, permissionId: P.ORG_DELETE, effect: "DENY",
  })) });
  for (const actor of [userId, platform]) await expect(getTargetGroupDeletionImpact(input("free",actor))).rejects.toMatchObject({ status: 403 });
});
