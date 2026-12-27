// Disposable database and synthetic session objects only; no token signing,
// HTTP, real accounts or configured database. The real JWT callback, target
// and actor authorization policies all run on the same Prisma fixture.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";
import { AUTHORIZATION_CONTEXT_VERSION, applyTrustedJwtState, issueTrustedSessionUpdateIntent, trustedUpdatePayload } from "../../lib/auth/trusted-session-state";

const fixture = vi.hoisted(() => ({ db: null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));
let memory, db;
const club = "synthetic", foreign = "foreign";
const actor = "operator", target = "subject";
const membership = userId => ({ tenantId_userId: { tenantId: club, userId } });
const token = () => ({
  sub: actor, id: actor, effectiveUserId: actor, actorUserId: actor,
  authenticatedAt: Date.now(), activeTenantId: club,
  authorizationContextVersion: AUTHORIZATION_CONTEXT_VERSION,
  authorizationContextRefreshedAt: Date.now(), isImpersonating: false,
});
async function start() {
  const original = token();
  const capability = issueTrustedSessionUpdateIntent({ kind: "start-impersonation", actorUserId: actor, targetUserId: target });
  return applyTrustedJwtState({ token: original, trigger: "update", session: trustedUpdatePayload(capability) }, db);
}
beforeAll(async () => {
  memory = await accessDatabase(); db = fixture.db = memory.db;
  await db.tenant.createMany({ data: [club, foreign].map(id => ({ id, key: id, name: "Fiktiver Verein" })) });
  await db.user.createMany({ data: [actor,target].map(id => ({
    id, email: id+"@example.invalid", firstName: "Test", lastName: id, passwordHash: "!", isActive: true,
  })) });
  await db.tenantMembership.createMany({ data: [actor,target].map(userId => ({ tenantId: club, userId })) });
  await db.tenantMembership.create({ data: { tenantId: foreign, userId: target } });
  await db.role.createMany({ data: [
    { id: "manager", key: "club_admin__"+club, name: "Tenant Admin", scope: "TENANT", tenantId: club, isSystem: true },
    { id: "user", key: "fictional-user", name: "User", scope: "TENANT", tenantId: club },
    { id: "platform", key: "super_admin", name: "SCE Superadmin", scope: "PLATFORM", isSystem: true },
  ] });
  await db.permission.createMany({ data: [
    { id: "impersonation", key: P.USERS_IMPERSONATE_TENANT, name: "Impersonate", module: "USERS", scope: "TENANT", grantableByAdmin: false },
    { id: "read", key: P.TEAMS_VIEW, name: "Read", module: "TEAMS", scope: "TENANT" },
  ] });
  await db.rolePermission.createMany({ data: [
    { roleId: "manager", permissionId: "impersonation" },
    { roleId: "user", permissionId: "read" },
  ] });
  await db.userRole.createMany({ data: [
    { userId: actor, roleId: "manager", tenantId: club },
    { userId: target, roleId: "user", tenantId: club },
  ] });
});
afterAll(async () => memory?.close());

test("actor authorization is rechecked at start and after role archive or membership loss", async () => {
  const valid = await start();
  expect(valid).toMatchObject({ sub: actor, id: target, effectiveUserId: target, activeTenantId: club, isImpersonating: true, permissionKeys: [P.TEAMS_VIEW] });
  await db.role.update({ where: { id: "manager" }, data: { isArchived: true } });
  expect(await applyTrustedJwtState({ token: structuredClone(valid) }, db)).toBeNull();
  expect(await start()).toMatchObject({ id: actor, isImpersonating: false });
  await db.role.update({ where: { id: "manager" }, data: { isArchived: false } });
  const again = await start();
  expect(again?.isImpersonating).toBe(true);
  await db.tenantMembership.update({ where: membership(actor), data: { isActive: false } });
  expect(await applyTrustedJwtState({ token: structuredClone(again) }, db)).toBeNull();
  await db.tenantMembership.update({ where: membership(actor), data: { isActive: true } });
});
test("a re-invited, platform-promoted or departed target is no longer impersonable", async () => {
  const valid = await start();
  expect(valid?.isImpersonating).toBe(true);
  const invitation = await db.passwordResetToken.create({ data: {
    userId: target, tokenHash: "synthetic-only", expiresAt: new Date(Date.now()+60_000), isInvitation: true, invitationTenantId: club,
  } });
  expect(await applyTrustedJwtState({ token: structuredClone(valid) }, db)).toBeNull();
  await db.passwordResetToken.update({ where: { id: invitation.id }, data: { usedAt: new Date() } });
  const assignment = await db.userRole.create({ data: { userId: target, roleId: "platform" } });
  expect(await applyTrustedJwtState({ token: structuredClone(valid) }, db)).toBeNull();
  await db.userRole.delete({ where: { id: assignment.id } });
  await db.tenantMembership.update({ where: membership(target), data: { isActive: false } });
  expect(await applyTrustedJwtState({ token: structuredClone(valid) }, db)).toBeNull();
  // The remaining foreign membership never substitutes for the pinned club.
  expect(await start()).toMatchObject({ id: actor, activeTenantId: club, isImpersonating: false });
});
