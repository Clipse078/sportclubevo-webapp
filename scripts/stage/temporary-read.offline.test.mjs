import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { readTemporaryAccessSnapshot } from "../../lib/permissions/services/temporary-read-access";
import { readFreshRecordPermissions } from "../../lib/permissions/services/effective-permission-resolver";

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
  const [last] = await database.db.$queryRaw`SELECT "expiresAt" FROM "TemporaryMemberGrant" WHERE id = 'late'`;
  expect(snapshot.temporary[0].expiresAt).toBe(last.expiresAt.toISOString());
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
