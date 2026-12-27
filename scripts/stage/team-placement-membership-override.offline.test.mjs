import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("team placement override preserves primary and secondary placements and rejects foreign categories", async () => {
  const db = await PGlite.create();
  try {
    await db.exec(`
      CREATE TYPE "PersonMembershipType" AS ENUM ('ACTIVE_MEMBER','PASSIVE_MEMBER','HONORARY_MEMBER','OTHER');
      CREATE TABLE "Tenant" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "PersonMembership" ("id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),"membershipType" "PersonMembershipType" NOT NULL);
      CREATE TABLE "TeamSeasonOrgUnit" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"), "isPrimary" BOOLEAN NOT NULL);
      INSERT INTO "Tenant" VALUES ('tenant-a'), ('tenant-b');
      INSERT INTO "PersonMembership" VALUES ('person-a','tenant-a','ACTIVE_MEMBER');
      INSERT INTO "TeamSeasonOrgUnit" VALUES ('primary','tenant-a',true), ('secondary','tenant-a',false);
    `);
    for (const migration of ["20261227173700_membership_categories", "20261227181900_team_placement_membership_override"]) {
      const path = new URL(`../../prisma/migrations/${migration}/migration.sql`, import.meta.url);
      await db.exec(readFileSync(path, "utf8"));
    }
    await db.exec(`
      INSERT INTO "MembershipCategory" ("id","tenantId","name","normalizedName","colorHex","legacyType","updatedAt")
      VALUES ('category-a','tenant-a','Junioren','junioren','#185A36','ACTIVE_MEMBER',now()),
             ('category-b','tenant-b','Senioren','senioren','#185A36','ACTIVE_MEMBER',now());
      UPDATE "TeamSeasonOrgUnit" SET "membershipCategoryOverrideId"='category-a' WHERE "id"='primary';
    `);
    await assert.rejects(
      db.exec('UPDATE "TeamSeasonOrgUnit" SET "membershipCategoryOverrideId"=\'category-b\' WHERE "id"=\'primary\''),
      { code: "23503" },
    );
    const { rows: placements } = await db.query('SELECT "id","isPrimary","membershipCategoryOverrideId" FROM "TeamSeasonOrgUnit" ORDER BY "id"');
    assert.deepEqual(placements, [
      { id: "primary", isPrimary: true, membershipCategoryOverrideId: "category-a" },
      { id: "secondary", isPrimary: false, membershipCategoryOverrideId: null },
    ]);
    const { rows: members } = await db.query('SELECT "categoryId" FROM "PersonMembership"');
    assert.deepEqual(members, [{ categoryId: null }]);
  } finally {
    await db.close();
  }
});
