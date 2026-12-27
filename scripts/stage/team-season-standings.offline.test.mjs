import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("standings migration preserves existing defaults and isolates a seasonal opt-out", async () => {
  const db = await PGlite.create();
  try {
    await db.exec(`
      CREATE TABLE "TeamSeason" ("id" TEXT PRIMARY KEY, "teamId" TEXT NOT NULL, "websiteVisible" BOOLEAN NOT NULL);
      INSERT INTO "TeamSeason" VALUES ('first-season', 'team-a', true), ('next-season', 'team-a', false);
    `);
    const migration = new URL("../../prisma/migrations/20261227180000_team_season_standings_setting/migration.sql", import.meta.url);
    await db.exec(readFileSync(migration, "utf8"));
    await db.exec(`
      UPDATE "TeamSeason" SET "standingsEnabled" = false WHERE "id" = 'first-season';
      INSERT INTO "TeamSeason" ("id", "teamId", "websiteVisible") VALUES ('new-team-season', 'team-b', false);
    `);
    const { rows } = await db.query('SELECT "id", "websiteVisible", "standingsEnabled" FROM "TeamSeason" ORDER BY "id"');
    assert.deepEqual(rows, [
      { id: "first-season", websiteVisible: true, standingsEnabled: false },
      { id: "new-team-season", websiteVisible: false, standingsEnabled: true },
      { id: "next-season", websiteVisible: false, standingsEnabled: true },
    ]);
    await assert.rejects(
      db.exec('UPDATE "TeamSeason" SET "standingsEnabled" = NULL WHERE "id" = \'first-season\''),
      { code: "23502" },
    );
  } finally {
    await db.close();
  }
});
