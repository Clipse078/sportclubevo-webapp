import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("organisation defaults keep legacy rows and cannot link foreign membership categories", async () => {
  const db = await PGlite.create();
  try {
    await db.exec(`
      CREATE TYPE "PersonMembershipType" AS ENUM ('ACTIVE_MEMBER','PASSIVE_MEMBER','HONORARY_MEMBER','OTHER');
      CREATE TABLE "Tenant" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "PersonMembership" ("id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),"membershipType" "PersonMembershipType" NOT NULL);
      CREATE TABLE "OrgUnit" ("id" TEXT PRIMARY KEY,"tenantId" TEXT REFERENCES "Tenant"("id"),"name" TEXT NOT NULL);
      INSERT INTO "Tenant" VALUES ('tenant-a'), ('tenant-b');
      INSERT INTO "PersonMembership" VALUES ('member-a', 'tenant-a', 'ACTIVE_MEMBER');
      INSERT INTO "OrgUnit" VALUES ('unit-a','tenant-a','Junioren'), ('unit-b','tenant-b','Senioren'), ('legacy',null,'Frühere Gruppe');
    `);
    for (const migration of ["20261227173700_membership_categories", "20261227181000_org_unit_membership_default"]) {
      const path = new URL(`../../prisma/migrations/${migration}/migration.sql`, import.meta.url);
      await db.exec(readFileSync(path, "utf8"));
    }
    await db.exec(`
      INSERT INTO "MembershipCategory" ("id","tenantId","name","normalizedName","colorHex","legacyType","updatedAt")
      VALUES ('category-a','tenant-a','Junioren','junioren','#185A36','ACTIVE_MEMBER',now()),
             ('category-b','tenant-b','Senioren','senioren','#185A36','ACTIVE_MEMBER',now());
      UPDATE "OrgUnit" SET "defaultMembershipCategoryId"='category-a' WHERE "id"='unit-a';
    `);
    await assert.rejects(
      db.exec('UPDATE "OrgUnit" SET "defaultMembershipCategoryId"=\'category-b\' WHERE "id"=\'unit-a\''),
      { code: "23503" },
    );
    await assert.rejects(
      db.exec('UPDATE "OrgUnit" SET "defaultMembershipCategoryId"=\'category-a\' WHERE "id"=\'legacy\''),
      { code: "23514" },
    );
    const { rows: units } = await db.query('SELECT "id","defaultMembershipCategoryId" FROM "OrgUnit" ORDER BY "id"');
    assert.deepEqual(units, [
      { id: "legacy", defaultMembershipCategoryId: null },
      { id: "unit-a", defaultMembershipCategoryId: "category-a" },
      { id: "unit-b", defaultMembershipCategoryId: null },
    ]);
    const { rows: memberships } = await db.query('SELECT "id","categoryId" FROM "PersonMembership"');
    assert.deepEqual(memberships, [{ id: "member-a", categoryId: null }]);
  } finally {
    await db.close();
  }
});
