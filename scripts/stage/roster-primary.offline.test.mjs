// Synthetic standalone PostgreSQL and the actual raw-SQL functions. No app
// connections, secrets, network or hosted migration/rehearsal SQL.
import { Prisma } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { disposable } from "./offline-db.mjs";
import { assignRosterPrimary, readRosterPrimaries, supportsRosterPrimary } from "../../lib/teams/roster-primary";

vi.mock("server-only", () => ({}));
let db, client;
const local = { tenantId: "club", seasonId: "now" };
const assign = (teamSeasonId, personId = "player", scope = local) =>
  assignRosterPrimary(client, { ...scope, teamSeasonId, personId });
const markers = (scope = local, ids = ["player"]) => readRosterPrimaries(client, scope, ids);

beforeAll(async () => {
  db = await disposable(`
    CREATE TABLE "Tenant"(id text PRIMARY KEY, status text);
    CREATE TABLE "Person"(id text PRIMARY KEY, "tenantId" text, "isActive" boolean, "isPlayer" boolean);
    CREATE TABLE "Team"(id text PRIMARY KEY, "tenantId" text, "isActive" boolean);
    CREATE TABLE "Season"(id text PRIMARY KEY, "isActive" boolean);
    CREATE TABLE "TeamSeason"(id text PRIMARY KEY, "seasonId" text, "teamId" text, "displayName" text, status text);
    CREATE TABLE "PlayerSquadMember"(id text PRIMARY KEY, "teamSeasonId" text, "personId" text,
      status text, "updatedAt" timestamp DEFAULT now(), UNIQUE("personId", "teamSeasonId"));
    INSERT INTO "Tenant" VALUES ('club','ACTIVE'), ('foreign','ACTIVE');
    INSERT INTO "Person" VALUES ('player','club',true,true), ('outsider','foreign',true,true);
    INSERT INTO "Team" VALUES ('red','club',true),('blue','club',true),('other','foreign',true);
    INSERT INTO "Season" VALUES ('now',true),('next',false);
    INSERT INTO "TeamSeason" VALUES
      ('red-now','now','red','Fiktiv Rot','ACTIVE'),('blue-now','now','blue','Fiktiv Blau','ACTIVE'),
      ('other-now','now','other','Fiktiv Fremd','ACTIVE'),('red-next','next','red','Fiktiv Rot nächstes Jahr','ACTIVE');
    INSERT INTO "PlayerSquadMember"(id,"teamSeasonId","personId",status) VALUES
      ('red-entry','red-now','player','ACTIVE'),('blue-entry','blue-now','player','INJURED'),
      ('next-entry','red-next','player','ACTIVE'),('other-entry','other-now','outsider','ACTIVE'),
      ('corrupt-entry','other-now','player','ACTIVE');
  `, "20261226131500_roster_primary_team");
  // Prisma.sql handles nested bound fragments (including Prisma.join), so this
  // adapter exercises the exact query plus parameter assembly.
  async function run(parts, ...values) {
    const query = Prisma.sql(parts, ...values);
    return db.query(query.text, query.values);
  }
  client = {
    $queryRaw: async (...args) => (await run(...args)).rows,
    $executeRaw: async (...args) => (await run(...args)).affectedRows,
  };
});
afterAll(async () => db?.close());
beforeEach(async () => {
  await db.exec("BEGIN");
  return async () => { await db.exec("ROLLBACK"); };
});

test("explicit primary changes retain both memberships; active/injured/absent and season marks are distinct", async () => {
  expect(await supportsRosterPrimary(client)).toBe(true);
  expect(await markers()).toEqual([]);
  await assign("red-now");
  expect(await markers()).toMatchObject([{ teamSeasonId: "red-now", available: true }]);
  await assign("blue-now");
  expect(await markers()).toMatchObject([{ teamSeasonId: "blue-now", available: true }]);
  const { rows } = await db.query('SELECT status FROM "PlayerSquadMember" WHERE "personId"=$1 AND "teamSeasonId" IN ($2,$3) ORDER BY status', ["player","red-now","blue-now"]);
  expect(rows).toEqual([{ status: "ACTIVE" }, { status: "INJURED" }]);
  expect(await markers({ tenantId: "club", seasonId: "next" })).toEqual([]);
  await db.query('UPDATE "PlayerSquadMember" SET status=$1 WHERE id=$2', ["ABSENT","blue-entry"]);
  expect(await markers()).toMatchObject([{ available: true }]);
  await db.query('UPDATE "PlayerSquadMember" SET status=$1 WHERE id=$2', ["ARCHIVED","blue-entry"]);
  expect(await markers()).toEqual([]);
});

test("foreign or inactive target cannot erase the old designation when the transaction rolls back", async () => {
  await assign("red-now");
  await db.exec("SAVEPOINT attempt");
  await expect(assign("other-now")).rejects.toThrow("Primary team assignment changed");
  await db.exec("ROLLBACK TO attempt");
  expect(await markers()).toMatchObject([{ teamSeasonId: "red-now" }]);
  await db.exec("SAVEPOINT inactive");
  await db.query('UPDATE "Tenant" SET status=$1 WHERE id=$2', ["INACTIVE","club"]);
  expect(await markers()).toMatchObject([{ available: false }]);
  await expect(assign("blue-now")).rejects.toThrow("Primary team assignment changed");
  await db.exec("ROLLBACK TO inactive");
  expect(await markers()).toMatchObject([{ teamSeasonId: "red-now", available: true }]);
});

test("mixed-tenant person/team rows never disclose or qualify as a local primary", async () => {
  await assign("other-now", "outsider", { tenantId: "foreign", seasonId: "now" });
  expect(await markers(local, ["player", "outsider"])).toEqual([]);
  // A historically corrupt marker can exist in the DB because the additive FK
  // binds season, not tenant; the application must independently scope both ends.
  await db.query('UPDATE "PlayerSquadMember" SET "rosterPrimarySeasonId"=$1 WHERE id=$2', ["now","corrupt-entry"]);
  expect(await markers()).toEqual([]);
  expect(await markers({ tenantId: "foreign", seasonId: "now" }, ["player"])).toEqual([]);
  expect(await markers({ tenantId: "foreign", seasonId: "now" }, ["outsider"])).toMatchObject([{ teamSeasonId: "other-now" }]);
});

test("inactive/non-player person or inactive team does not count as a valid active designation", async () => {
  await assign("red-now");
  for (const sql of [
    'UPDATE "Person" SET "isActive"=false WHERE id=$1',
    'UPDATE "Person" SET "isPlayer"=false WHERE id=$1',
    'UPDATE "Team" SET "isActive"=false WHERE id=$1',
    'UPDATE "TeamSeason" SET status=\'ARCHIVED\' WHERE id=$1',
  ]) {
    await db.exec("SAVEPOINT state");
    await db.query(sql, [sql.includes('"TeamSeason"') ? "red-now" : sql.includes('"Team"') ? "red" : "player"]);
    expect(await markers()).toMatchObject([{ available: false }]);
    await db.exec("ROLLBACK TO state");
  }
});
