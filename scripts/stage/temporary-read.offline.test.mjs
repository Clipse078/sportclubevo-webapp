import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { issueTemporaryRead } from "../../lib/permissions/services/temporary-read-issue";
import { accessDatabase } from "./access-memory.mjs";
import { readTemporaryAccessSnapshot } from "../../lib/permissions/services/temporary-read-access";
import { readFreshRecordPermissions } from "../../lib/permissions/services/effective-permission-resolver";

import { temporaryReadAction } from "../../lib/permissions/temporary-read-action";
const auth = vi.hoisted(() => ({ gate: vi.fn() }));
vi.mock("@/lib/permissions/require-api-any-permission", () => ({ requireApiAnyPermission: auth.gate }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return database.db; } }));
let database;
const subject = { tenantId: "alpha", tenantKey: "alpha", userId: "member" };
const read = (input = subject) => database.db.$transaction(
  tx => readTemporaryAccessSnapshot(tx, input), { isolationLevel: "Serializable" });

beforeAll(async () => {
  database = await accessDatabase({ temporaryReads: true });
  const { db } = database;
  await db.tenant.createMany({ data: ["alpha", "beta"].map(id => ({ id, key: id, name: id })) });
  await db.user.create({ data: { id: "member", email: "member@example.invalid",
    passwordHash: "!", firstName: "Test", lastName: "Member" } });
  await db.tenantMembership.createMany({ data: ["alpha", "beta"].map(tenantId =>
    ({ id: tenantId, tenantId, userId: subject.userId })) });
  await db.permission.createMany({ data: ["teams.view", "teams.manage", "finance.approve"].map(key =>
    ({ id: key, key, name: key, module: "USERS", grantableByAdmin: true })) });
  await db.user.create({ data: { id: "admin", email: "admin@example.invalid", passwordHash: "!",
    firstName: "Admin", lastName: "Test" } });
  await db.tenantMembership.create({ data: { userId: "admin", tenantId: "alpha" } });
  await db.role.create({ data: { id: "leader", key: "club_admin__alpha", name: "Admin",
    tenantId: "alpha", scope: "TENANT", isSystem: true } });
  await db.userRole.create({ data: { userId: "admin", tenantId: "alpha", roleId: "leader" } });
  const held = ["events.view", "users.view", "users.manage_memberships"];
  await db.permission.createMany({ data: [...held, "tasks.view"].map(key => ({
    id: key, key, name: key, module: "USERS", grantableByAdmin: true,
  })) });
  await db.rolePermission.createMany({ data: held.map(permissionId => ({ permissionId, roleId: "leader" })) });
  await db.$executeRaw`
    INSERT INTO "TemporaryMemberGrant" ("id","membershipId","membershipRevision","permissionId","expiresAt")
    SELECT v.id, m.id, m."updatedAt", v.permission, statement_timestamp() + v.duration
    FROM "TenantMembership" m CROSS JOIN (VALUES
      ('early','teams.view',interval '1 hour'), ('late','teams.view',interval '2 hours'),
      ('manage','teams.manage',interval '2 hours'), ('finance','finance.approve',interval '2 hours')
    ) AS v(id,permission,duration) WHERE m.id = 'alpha'
  `;
});
afterAll(async () => { await database?.close(); });

afterEach(async () => {
  const { db } = database;
  await db.$executeRaw`DELETE FROM "TemporaryMemberGrant" WHERE "permissionId" = 'events.view'`;
  await db.userPermissionOverride.deleteMany({ where: { userId: "member" } });
  await db.tenantMembership.update({ where: { id: "alpha" }, data: { isActive: true } });
  await db.$executeRaw`UPDATE "TemporaryMemberGrant" g
    SET "membershipRevision" = m."updatedAt", "revokedAt" = NULL,
        "issuedAt" = statement_timestamp() - interval '1 minute',
        "expiresAt" = statement_timestamp() + CASE WHEN g.id = 'early' THEN interval '1 hour' ELSE interval '2 hours' END
    FROM "TenantMembership" m WHERE m.id = g."membershipId"`;
});

test("the next read drops expired grants without a sign-out or cleanup job", async () => {
  const { db } = database;
  expect((await read()).readKeys).toEqual(["teams.view"]);
  await db.$executeRaw`UPDATE "TemporaryMemberGrant" SET "issuedAt" = statement_timestamp() - interval '1 hour',
    "expiresAt" = statement_timestamp() WHERE id = 'late'`;
  expect((await read()).readKeys).toEqual(["teams.view"]);
  await db.$executeRaw`UPDATE "TemporaryMemberGrant" SET "issuedAt" = statement_timestamp() - interval '1 hour',
    "expiresAt" = statement_timestamp() WHERE id = 'early'`;
  expect(await read()).toEqual({ readKeys: [], temporary: [] });
});

test("temporary reads are club-bound and never become mutation or delegation authority", async () => {
  const snapshot = await read();
  expect(snapshot.readKeys).toEqual(["teams.view"]);
  expect(snapshot.temporary).toHaveLength(1);
  const [last] = await database.db.$queryRaw`SELECT FLOOR(EXTRACT(EPOCH FROM "expiresAt") * 1000)::float8 AS instant FROM "TemporaryMemberGrant" WHERE id = 'late'`;
  expect(snapshot.temporary[0].expiresAt).toBe(new Date(last.instant).toISOString());
  expect(await read({ ...subject, tenantKey: "beta" })).toBeNull();
  expect((await read({ ...subject, tenantId: "beta", tenantKey: "beta" })).readKeys).toEqual([]);
  expect((await readFreshRecordPermissions(database.db, subject)).tenant).toEqual([]);
});

test("the same account sees immediate denial and revocation while permanent grants survive", async () => {
  const { db } = database;
  const identity = { tenantId: "alpha", userId: "member", permissionId: "teams.view" };
  await db.userPermissionOverride.create({ data: { ...identity, effect: "DENY" } });
  expect((await read()).readKeys).toEqual([]);
  await db.userPermissionOverride.updateMany({ where: identity, data: { effect: "ALLOW" } });
  expect(await read()).toEqual({ readKeys: ["teams.view"], temporary: [] });
  await db.$executeRaw`UPDATE "TemporaryMemberGrant" SET "revokedAt" = statement_timestamp()`;
  expect((await read()).readKeys).toEqual(["teams.view"]);
  await db.userPermissionOverride.deleteMany({ where: identity });
  expect((await read()).readKeys).toEqual([]);
  await db.tenantMembership.update({ where: { id: "alpha" }, data: { isActive: false } });
  expect(await read()).toBeNull();
});

const context = { actorId: "admin", tenantKey: "alpha", tenantId: "alpha", impersonating: false };
async function request() {
  const [clock] = await database.db.$queryRaw`SELECT FLOOR(EXTRACT(EPOCH FROM statement_timestamp()) * 1000)::float8 AS now_ms`;
  return { userId: "member", key: "events.view", expiresAt: new Date(clock.now_ms + 3600000), confirmation: null };
}

test("only confirmed temporary reads are issued and audited once", async () => {
  const input = await request();
  const { db } = database;
  const preview = await issueTemporaryRead(db, context, input);
  expect(preview.status).toBe("preview");
  expect((await read()).readKeys).not.toContain(input.key);
  const confirmed = { ...input, confirmation: preview.revision };
  const issued = await issueTemporaryRead(db, context, confirmed);
  expect(issued.status).toBe("issued");
  expect((await read()).readKeys).toContain(input.key);
  expect((await issueTemporaryRead(db, context, confirmed)).status).toBe("unavailable");
  expect(await db.auditLog.count({ where: { actorUserId: "admin", tenantId: "alpha",
    action: "TEMPORARY_READ_ISSUED", entityId: issued.id } })).toBe(1);
  expect((await readFreshRecordPermissions(db, subject)).tenant).toEqual([]);
});

test("rejects changed deadlines, impersonation, self, foreign club and ineligible permissions", async () => {
  const { db } = database;
  const input = await request();
  const plan = await issueTemporaryRead(db, context, input);
  expect(plan.status).toBe("preview");
  for (const patch of [{ key: "tasks.view" }, { key: "teams.manage" }, { key: "finance.approve" },
    { userId: "admin" }, { expiresAt: new Date(0) },
    { expiresAt: new Date(input.expiresAt.getTime() + 1), confirmation: plan.revision }]) {
    expect((await issueTemporaryRead(db, context, { ...input, ...patch })).status).toBe("unavailable");
  }
  for (const patch of [{ impersonating: true }, { tenantId: "beta", tenantKey: "beta" }]) {
    expect((await issueTemporaryRead(db, { ...context, ...patch }, input)).status).toBe("unavailable");
  }
  await db.userPermissionOverride.create({ data: { tenantId: "alpha", userId: "member",
    permissionId: input.key, effect: "DENY" } });
  expect((await issueTemporaryRead(db, context, { ...input, confirmation: plan.revision })).status).toBe("unavailable");
  expect((await read()).readKeys).not.toContain(input.key);
});

test("changing the membership after preview cancels the grant", async () => {
  const { db } = database;
  const input = await request();
  const plan = await issueTemporaryRead(db, context, input);
  expect(plan.status).toBe("preview");
  await db.tenantMembership.update({ where: { id: "alpha" }, data: { updatedAt: new Date(12345) } });
  const outcome = await issueTemporaryRead(db, context, { ...input, confirmation: plan.revision });
  expect(outcome.status).toBe("unavailable");
  expect((await read()).readKeys).not.toContain(input.key);
});

test("database rejection of the audit entry rolls back the grant", async () => {
  const { db } = database;
  const input = await request();
  const plan = await issueTemporaryRead(db, context, input);
  expect(plan.status).toBe("preview");
  await db.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT rehearsal_reject_issue
    CHECK (action <> 'TEMPORARY_READ_ISSUED') NOT VALID`;
  try {
    await expect(issueTemporaryRead(db, context, { ...input, confirmation: plan.revision }))
      .rejects.toThrow(/rehearsal_reject_issue|constraint/i);
    expect((await read()).readKeys).not.toContain(input.key);
  } finally {
    await db.$executeRaw`ALTER TABLE "AuditLog" DROP CONSTRAINT rehearsal_reject_issue`;
  }
});

test("editor action checks the active session on preview and confirmation", async () => {
  const input = await request();
  const session = { id: "admin", activeTenantId: "alpha" };
  auth.gate.mockResolvedValue({ ok: true, session: { user: session } });
  const call = confirmation => temporaryReadAction("alpha", input.userId, input.key,
    input.expiresAt.toISOString(), confirmation);
  try {
    vi.stubEnv("SCE_TEMPORARY_READ_REHEARSAL", "0");
    expect((await call(null)).status).toBe("unavailable");
    expect(auth.gate).not.toHaveBeenCalled();
    vi.stubEnv("SCE_TEMPORARY_READ_REHEARSAL", "1");
    const plan = await call(null);
    expect(plan.status).toBe("preview");
    for (const patch of [{ activeTenantId: "beta" }, { isImpersonating: true }, { actorUserId: "other" }]) {
      auth.gate.mockResolvedValueOnce({ ok: true, session: { user: { ...session, ...patch } } });
      expect((await call(plan.revision)).status).toBe("unavailable");
    }
    expect((await read()).readKeys).not.toContain(input.key);
    expect((await call(plan.revision)).status).toBe("issued");
    expect((await read()).readKeys).toContain(input.key);
  } finally { vi.unstubAllEnvs(); }
});

test("an arbitrary deadline beyond the longest editor preset is denied before preview", async () => {
  const [clock] = await database.db.$queryRaw`SELECT FLOOR(EXTRACT(EPOCH FROM statement_timestamp()) * 1000)::float8 AS now_ms`;
  const limit = new Date(clock.now_ms + 168 * 3600000);
  expect((await issueTemporaryRead(database.db, context, { ...(await request()), expiresAt: limit })).status).toBe("preview");
  const tooLong = { ...(await request()), expiresAt: new Date(clock.now_ms + 169 * 3600000) };
  expect(await issueTemporaryRead(database.db, context, tooLong)).toEqual({ status: "unavailable" });
});

test("session hint uses database time, bound membership and the next effective read expiry", async () => {
  const { nextTemporaryReadRefresh } = await import("../../lib/permissions/services/temporary-read-refresh");
  const user = { id: "member", activeTenantId: "alpha", activeMembershipId: "alpha" };
  const { db } = database;
  try {
    vi.stubEnv("SCE_TEMPORARY_READ_REHEARSAL", "0");
    expect(await nextTemporaryReadRefresh({}, user)).toBeNull();
    vi.stubEnv("SCE_TEMPORARY_READ_REHEARSAL", "1");
    for (const change of [{ activeTenantId: "beta" }, { activeMembershipId: "beta" }, { id: "admin" },
      { isImpersonating: true }, { actorUserId: "admin" }, { effectiveUserId: "admin" }]) {
      expect(await nextTemporaryReadRefresh(db, { ...user, ...change })).toBeNull();
    }
    expect(await nextTemporaryReadRefresh(db, user)).toBeGreaterThan(7_000_000);
    const input = await request();
    const plan = await issueTemporaryRead(db, context, input);
    expect(plan.status).toBe("preview");
    expect((await issueTemporaryRead(db, context, { ...input, confirmation: plan.revision })).status).toBe("issued");
    expect((await read()).temporary.find(entry => entry.key === input.key)?.expiresAt).toBe(plan.expiresAt);
    const delay = await nextTemporaryReadRefresh(db, user);
    expect(delay).toBeGreaterThan(3_500_000);
    expect(delay).toBeLessThanOrEqual(3_600_000);
    await db.$executeRaw`UPDATE "TemporaryMemberGrant" SET "revokedAt" = statement_timestamp()`;
    expect(await nextTemporaryReadRefresh(db, user)).toBeNull();
  } finally { vi.unstubAllEnvs(); }
});
