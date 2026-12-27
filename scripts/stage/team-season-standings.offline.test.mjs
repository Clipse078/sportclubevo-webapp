import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("sporting settings migrations preserve existing defaults and isolate seasonal choices", async () => {
  const db = await PGlite.create();
  try {
    await db.exec(`
      CREATE TABLE "TeamSeason" ("id" TEXT PRIMARY KEY, "teamId" TEXT NOT NULL, "websiteVisible" BOOLEAN NOT NULL);
      INSERT INTO "TeamSeason" VALUES ('first-season', 'team-a', true), ('next-season', 'team-a', false);
    `);
    for (const name of ["20261227180000_team_season_standings_setting", "20261227182600_team_season_tournament_mode"]) {
      const migration = new URL(`../../prisma/migrations/${name}/migration.sql`, import.meta.url);
      await db.exec(readFileSync(migration, "utf8"));
    }
    await db.exec(`
      UPDATE "TeamSeason" SET "standingsEnabled" = false, "tournamentOnly" = true WHERE "id" = 'first-season';
      INSERT INTO "TeamSeason" ("id", "teamId", "websiteVisible") VALUES ('new-team-season', 'team-b', false);
    `);
    const { rows } = await db.query('SELECT "id", "websiteVisible", "standingsEnabled", "tournamentOnly" FROM "TeamSeason" ORDER BY "id"');
    assert.deepEqual(rows, [
      { id: "first-season", websiteVisible: true, standingsEnabled: false, tournamentOnly: true },
      { id: "new-team-season", websiteVisible: false, standingsEnabled: true, tournamentOnly: false },
      { id: "next-season", websiteVisible: false, standingsEnabled: true, tournamentOnly: false },
    ]);
    await assert.rejects(
      db.exec('UPDATE "TeamSeason" SET "standingsEnabled" = NULL WHERE "id" = \'first-season\''),
      { code: "23502" },
    );
  } finally {
    await db.close();
  }
});
