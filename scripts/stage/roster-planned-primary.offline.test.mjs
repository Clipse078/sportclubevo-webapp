// Actual new designation SQL with the checked-in primary constraint on a
// disposable PGlite database. No hosted connections or credentials.
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { disposable, bind } from "./offline-db.mjs";
import { assignPlannedRosterPrimary } from "../../lib/teams/roster-primary";
vi.mock("server-only", () => ({}));
let db, client;
const scope = {tenantId:"club",fromSeasonId:"current",seasonId:"future",personId:"player",teamSeasonId:"next-red"};
beforeAll(async()=>{
  db=await disposable(`
    CREATE TABLE "Tenant"(id text PRIMARY KEY,status text);
    CREATE TABLE "Person"(id text PRIMARY KEY,"tenantId" text,"isActive" boolean,"isPlayer" boolean);
    CREATE TABLE "Team"(id text PRIMARY KEY,"tenantId" text,"isActive" boolean);
    CREATE TABLE "Season"(id text PRIMARY KEY,"isActive" boolean,"startDate" timestamp);
    CREATE TABLE "TeamSeason"(id text PRIMARY KEY,"seasonId" text,"teamId" text,"displayName" text,status text);
    CREATE TABLE "PlayerSquadMember"(id text PRIMARY KEY,"teamSeasonId" text,"personId" text,status text,
      "updatedAt" timestamp DEFAULT now(),"isWebsiteVisible" boolean DEFAULT false, UNIQUE("personId","teamSeasonId"));
    INSERT INTO "Tenant" VALUES ('club','ACTIVE'),('foreign','ACTIVE');
    INSERT INTO "Person" VALUES ('player','club',true,true),('outsider','foreign',true,true);
    INSERT INTO "Team" VALUES ('red','club',true),('blue','club',true),('other','foreign',true);
    INSERT INTO "Season" VALUES ('current',true,'2026-07-01'),('future',false,'2027-07-01'),('past',false,'2025-07-01');
    INSERT INTO "TeamSeason" VALUES
      ('current-red','current','red','Rot','ACTIVE'),('current-blue','current','blue','Blau','ACTIVE'),
      ('next-red','future','red','Rot','ACTIVE'),('next-blue','future','blue','Blau','ACTIVE'),
      ('next-other','future','other','Fremd','ACTIVE'),('past-red','past','red','Rot','ACTIVE');
    INSERT INTO "PlayerSquadMember"(id,"teamSeasonId","personId",status) VALUES
      ('old-primary','current-red','player','ACTIVE'),('old-secondary','current-blue','player','INJURED'),
      ('new','next-red','player','ACTIVE'),('past','past-red','player','ACTIVE'),('foreign','next-other','outsider','ACTIVE');
  `,"20261226131500_roster_primary_team");
  await db.exec(`UPDATE "PlayerSquadMember" SET "rosterPrimarySeasonId"='current' WHERE id='old-primary'`);
  client=bind(db);
});
afterAll(async()=>db?.close());
beforeEach(async()=>{await db.exec("BEGIN");return async()=>{await db.exec("ROLLBACK");}});
const mark=async id=>(await db.query('SELECT "rosterPrimarySeasonId",status,"isWebsiteVisible" FROM "PlayerSquadMember" WHERE id=$1',[id])).rows[0];
test("designates only the newly published future row, never removing a current primary or secondary",async()=>{
  await assignPlannedRosterPrimary(client,scope);
  expect(await mark("new")).toEqual({rosterPrimarySeasonId:"future",status:"ACTIVE",isWebsiteVisible:false});
  expect(await mark("old-primary")).toMatchObject({rosterPrimarySeasonId:"current",status:"ACTIVE"});
  expect(await mark("old-secondary")).toMatchObject({rosterPrimarySeasonId:null,status:"INJURED"});
  await expect(assignPlannedRosterPrimary(client,scope)).rejects.toThrow("Future roster changed");
});
test.each([
  [`UPDATE "Season" SET "isActive"=false WHERE id='current'`,scope],
  [`UPDATE "Season" SET "isActive"=true WHERE id='future'`,scope],
  [`UPDATE "Person" SET "isPlayer"=false WHERE id='player'`,scope],
  [`UPDATE "TeamSeason" SET status='ARCHIVED' WHERE id='next-red'`,scope],
  [`UPDATE "PlayerSquadMember" SET "isWebsiteVisible"=true WHERE id='new'`,scope],
  ["SELECT 1",{...scope,seasonId:"past",teamSeasonId:"past-red"}],
  ["SELECT 1",{...scope,teamSeasonId:"next-other",personId:"outsider"}],
  [`INSERT INTO "PlayerSquadMember"(id,"teamSeasonId","personId",status) VALUES ('other','next-blue','player','INJURED')`,scope],
])("rejects unsafe or stale placement without altering old assignments: %s",async(sql,target)=>{
  await db.exec(sql);
  await expect(assignPlannedRosterPrimary(client,target)).rejects.toThrow("Future roster changed");
  expect(await mark("new")).toMatchObject({rosterPrimarySeasonId:null});
  expect(await mark("old-primary")).toMatchObject({rosterPrimarySeasonId:"current"});
});

test.each(["INJURED","ABSENT"])("designates only a private new row with exactly the reviewed playing status %s",async(status)=>{
  await db.query('UPDATE "PlayerSquadMember" SET status=$1 WHERE id=$2',[status,"new"]);
  await expect(assignPlannedRosterPrimary(client,scope)).rejects.toThrow("Future roster changed");
  await assignPlannedRosterPrimary(client,{...scope,status});
  expect(await mark("new")).toEqual({rosterPrimarySeasonId:"future",status,isWebsiteVisible:false});
  expect(await mark("old-primary")).toMatchObject({rosterPrimarySeasonId:"current",status:"ACTIVE"});
  expect(await mark("old-secondary")).toMatchObject({rosterPrimarySeasonId:null,status:"INJURED"});
});
