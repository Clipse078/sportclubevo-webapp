// Synthetic in-memory PostgreSQL only; cannot connect to any hosted database.
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

test("canonical additive membership category migration preserves legacy rows and enforces tenant boundaries", async () => {
  const db = await PGlite.create();
  try {
    await db.exec(`
      CREATE TYPE "PersonMembershipType" AS ENUM ('ACTIVE_MEMBER','PASSIVE_MEMBER','HONORARY_MEMBER','OTHER');
      CREATE TABLE "Tenant" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "PersonMembership" ("id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),"membershipType" "PersonMembershipType" NOT NULL,"startsAt" DATE NOT NULL,"endsAt" DATE);
      INSERT INTO "Tenant" VALUES ('alpha'), ('beta');
      INSERT INTO "PersonMembership" VALUES ('a-legacy','alpha','PASSIVE_MEMBER','2024-01-01',NULL),('b-legacy','beta','HONORARY_MEMBER','2020-01-01','2025-01-01');
    `);
    await db.exec(readFileSync(new URL("../../prisma/migrations/20261227173700_membership_categories/migration.sql", import.meta.url),"utf8"));
    const legacy = await db.query('SELECT "id","membershipType","categoryId","startsAt"::text AS "start" FROM "PersonMembership" ORDER BY "id"');
    assert.deepEqual(legacy.rows, [{id:"a-legacy",membershipType:"PASSIVE_MEMBER",categoryId:null,start:"2024-01-01"},{id:"b-legacy",membershipType:"HONORARY_MEMBER",categoryId:null,start:"2020-01-01"}]);
    await db.exec(`INSERT INTO "MembershipCategory" ("id","tenantId","name","normalizedName","colorHex","legacyType","updatedAt") VALUES
      ('cat-a','alpha','Passivmitglied','passivmitglied','#24763C','PASSIVE_MEMBER',now()),
      ('cat-b','beta','Passivmitglied','passivmitglied','#F4AE42','PASSIVE_MEMBER',now()),
      ('cat-wrong','alpha','Kinderfussball','kinderfussball','#165C36','ACTIVE_MEMBER',now());`);
    await assert.rejects(db.exec(`UPDATE "PersonMembership" SET "categoryId"='cat-b' WHERE "id"='a-legacy'`), error => error.code === "23503");
    await assert.rejects(db.exec(`UPDATE "PersonMembership" SET "categoryId"='cat-wrong' WHERE "id"='a-legacy'`), error => error.code === "23503");
    await assert.rejects(db.exec(`INSERT INTO "MembershipCategory" ("id","tenantId","name","normalizedName","colorHex","legacyType","updatedAt") VALUES ('dupe','alpha','KINDERFUSSBALL','kinderfussball','#FFFFFF','OTHER',now())`), error => error.code === "23505");
    await assert.rejects(db.exec(`INSERT INTO "MembershipCategory" ("id","tenantId","name","normalizedName","colorHex","legacyType","updatedAt") VALUES ('bad','alpha','Test','test','red','OTHER',now())`), error => error.code === "23514");
    await db.exec(`UPDATE "PersonMembership" SET "categoryId"='cat-a' WHERE "id"='a-legacy'; UPDATE "MembershipCategory" SET "archivedAt"=now() WHERE "id"='cat-a';`);
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM "PersonMembership" WHERE "categoryId"='cat-a'`)).rows[0].n, 1);
    await assert.rejects(db.exec(`UPDATE "PersonMembership" SET "membershipType"='OTHER' WHERE "id"='a-legacy'`), error => error.code === "23503");
    await assert.rejects(db.exec(`DELETE FROM "MembershipCategory" WHERE "id"='cat-a'`), error => error.code === "23503");
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM "PersonMembership"`)).rows[0].n, 2);
  } finally { await db.close(); }
});
