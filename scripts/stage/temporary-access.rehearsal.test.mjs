// node --test scripts/stage/temporary-access.rehearsal.test.mjs
// In-memory only. No environment file, network or application database.
import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const read = async (club = "A") => (await db.query(
  'SELECT key FROM "CurrentTemporaryMemberGrant" WHERE "tenantId" = $1 AND "userId" = $2',
  [club, "member"],
)).rows.map(row => row.key);

before(async () => {
  await db.exec(`
    CREATE TABLE "Tenant" (id text PRIMARY KEY, status text);
    CREATE TABLE "User" (id text PRIMARY KEY, "isActive" boolean);
    CREATE TABLE "TenantMembership" (id text PRIMARY KEY, "tenantId" text, "userId" text, "isActive" boolean, "updatedAt" timestamp(3));
    CREATE TABLE "Permission" (id text PRIMARY KEY, key text, scope text, "grantableByAdmin" boolean);
    CREATE TABLE "UserPermissionOverride" ("tenantId" text, "userId" text, "permissionId" text, effect text);
    INSERT INTO "Tenant" VALUES ('A','ACTIVE'), ('B','ACTIVE');
    INSERT INTO "User" VALUES ('member',true);
    INSERT INTO "TenantMembership" VALUES ('ma','A','member',true,'2026-01-01'), ('mb','B','member',true,'2026-01-01');
    INSERT INTO "Permission" VALUES ('p','teams.view','TENANT',true);
    INSERT INTO "UserPermissionOverride" VALUES ('B','member','p','DENY');
  `);
  await db.exec(await readFile(new URL("./temporary-access.rehearsal.sql", import.meta.url), "utf8"));
});
beforeEach(async () => {
  await db.exec(`BEGIN;
    INSERT INTO "TemporaryMemberGrant" VALUES ('g','ma','2026-01-01','p',
      statement_timestamp() - interval '1 hour', statement_timestamp() + interval '1 hour', NULL);`);
});
afterEach(async () => { await db.exec("ROLLBACK"); });
after(async () => { await db.close(); });

test("other club denial and permanent override rewrites do not widen access", async () => {
  assert.deepEqual(await read(), ["teams.view"]);
  assert.deepEqual(await read("B"), []);
  await db.exec(`INSERT INTO "UserPermissionOverride" VALUES ('A','member','p','DENY')`);
  assert.deepEqual(await read(), []);
  await db.exec(`UPDATE "TemporaryMemberGrant" SET "expiresAt" = statement_timestamp();
    DELETE FROM "UserPermissionOverride" WHERE "tenantId" = 'A'`);
  assert.deepEqual(await read(), []);
});

for (const [name, sql] of Object.entries({
  expired: `UPDATE "TemporaryMemberGrant" SET "expiresAt" = statement_timestamp()`,
  scheduled: `UPDATE "TemporaryMemberGrant" SET "issuedAt" = statement_timestamp() + interval '5 minutes'`,
  revoked: `UPDATE "TemporaryMemberGrant" SET "revokedAt" = statement_timestamp()`,
  inactive: `UPDATE "User" SET "isActive" = false`,
  archived: `UPDATE "Tenant" SET status = 'ARCHIVED' WHERE id = 'A'`,
  suspended: `UPDATE "TenantMembership" SET "isActive" = false`,
  reactivated: `UPDATE "TenantMembership" SET "updatedAt" = '2026-02-01' WHERE id = 'ma'`,
  rejoined: `DELETE FROM "TenantMembership" WHERE id = 'ma';
    INSERT INTO "TenantMembership" VALUES ('new','A','member',true,'2026-01-01')`,
  sensitive: `UPDATE "Permission" SET key = 'finance.approve'`,
  unclassified: `UPDATE "Permission" SET key = 'future.view'`,
  platform: `UPDATE "Permission" SET scope = 'PLATFORM'`,
  protected: `UPDATE "Permission" SET "grantableByAdmin" = false`,
})) {
  test(name, async () => {
    assert.deepEqual(await read(), ["teams.view"]);
    await db.exec(sql);
    assert.deepEqual(await read(), []);
  });
}

test("rejects a non-expiring deadline", async () => {
  await assert.rejects(db.exec(`UPDATE "TemporaryMemberGrant" SET "expiresAt" = 'infinity'`), { code: "23514" });
});

const revoke = async (club = "A", member = "ma", actor = "admin") =>
  (await db.query("SELECT pg_temp.revoke_temporary_read($1,$2,$3,$4) AS changed",
    [actor, club, member, "g"])).rows[0].changed;

test("revocation binds tenant and membership, records one audit and preserves an independent grant", async () => {
  await db.exec(`INSERT INTO "User" VALUES ('admin',true);
    INSERT INTO "TemporaryMemberGrant" VALUES ('sibling','ma','2026-01-01','p',
      statement_timestamp() - interval '1 hour', statement_timestamp() + interval '1 hour', NULL)`);
  assert.equal(await revoke("B"), false);
  assert.equal(await revoke("A", "mb"), false);
  assert.equal(await revoke(), true);
  assert.equal(await revoke(), false);
  assert.deepEqual(await read(), ["teams.view"]);
  assert.deepEqual((await db.query('SELECT "actorId", "grantId" FROM "TemporaryGrantRevocationAudit"')).rows,
    [{ actorId: "admin", grantId: "g" }]);
});

test("failed audit rolls back revocation and a subsequent valid revocation removes the last grant", async () => {
  await db.exec("SAVEPOINT before_audit");
  await assert.rejects(revoke("A", "ma", "missing"), { code: "23503" });
  await db.exec("ROLLBACK TO SAVEPOINT before_audit");
  assert.deepEqual(await read(), ["teams.view"]);
  await db.exec(`INSERT INTO "User" VALUES ('admin',true)`);
  assert.equal(await revoke(), true);
  assert.deepEqual(await read(), []);
});
