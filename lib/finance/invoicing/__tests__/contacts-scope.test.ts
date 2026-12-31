import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { expect, it } from "vitest";
import { contacts } from "../service";

// A disposable database, with only the columns used by the recipient lookup.
// No application connection, invoicing, dispatch, or real club records.
it("keeps the active membership gate and tenant isolation when adding recipient metadata", async () => {
  const pg = await PGlite.create();
  const port = 40000 + Math.floor(Math.random() * 10000);
  const server = new PGLiteSocketServer({ db: pg, port, host: "127.0.0.1" });
  let db: PrismaClient | undefined;
  try {
    await pg.exec(`
      CREATE TYPE "PersonMembershipStatus" AS ENUM ('ACTIVE','INACTIVE','ENDED');
      CREATE TYPE "PersonMembershipType" AS ENUM ('ACTIVE_MEMBER','PASSIVE_MEMBER','HONORARY_MEMBER','OTHER');
      CREATE TYPE "PlayerSquadStatus" AS ENUM ('ACTIVE','INACTIVE','INJURED','ABSENT','ARCHIVED');
      CREATE TYPE "TeamSeasonStatus" AS ENUM ('ACTIVE','INACTIVE','ARCHIVED');
      CREATE TYPE "TeamCategory" AS ENUM ('KINDERFUSSBALL','JUNIOREN','AKTIVE','FRAUEN','SENIOREN','TRAININGSGRUPPE');
      CREATE TABLE "Person" (
        id text primary key, "tenantId" text, "isActive" boolean, "firstName" text, "lastName" text,
        "dateOfBirth" timestamp, email text, "imageUrl" text, street text, "houseNumber" text,
        "postalCode" text, city text, country text
      );
      CREATE TABLE "PersonMembership" (
        id text primary key, "personId" text, "tenantId" text, status "PersonMembershipStatus",
        "startsAt" timestamp, "endsAt" timestamp, "membershipType" "PersonMembershipType", notes text
      );
      CREATE TABLE "Team" (id text primary key, "tenantId" text, name text, category "TeamCategory", "isActive" boolean);
      CREATE TABLE "Season" (id text primary key, "isActive" boolean);
      CREATE TABLE "TeamSeason" (id text primary key, "teamId" text, "seasonId" text, status "TeamSeasonStatus");
      CREATE TABLE "PlayerSquadMember" (id text primary key, "personId" text, "teamSeasonId" text, status "PlayerSquadStatus");
      CREATE TABLE "ClubFinanceParty" (
        id text primary key, "tenantId" text, name text, email text, source text,
        customer boolean, archived boolean, address jsonb
      );
      INSERT INTO "Person" (id,"tenantId","isActive","firstName","lastName") VALUES
        ('valid','a',true,'Test','A'),('manual','a',true,'Test','B'),
        ('roster-only','a',true,'Test','C'),('expired','a',true,'Test','D'),
        ('future','a',true,'Test','E'),('inactive','a',false,'Test','F'),
        ('foreign','b',true,'Test','G'),('wrong-tenant-membership','a',true,'Test','H');
      INSERT INTO "PersonMembership" VALUES
        ('csv-membership-valid','valid','a','ACTIVE','2000-01-01',null,'OTHER','CSV-Kategorie: Junioren'),
        ('csv-membership-duplicate','valid','a','ACTIVE','2000-01-01',null,'OTHER','CSV-Kategorie: Junioren'),
        ('manual-valid','manual','a','ACTIVE','2000-01-01',null,'ACTIVE_MEMBER','CSV-Kategorie: Do not use'),
        ('expired','expired','a','ACTIVE','2000-01-01','2001-01-01','ACTIVE_MEMBER',null),
        ('future','future','a','ACTIVE','2199-01-01',null,'ACTIVE_MEMBER',null),
        ('inactive','inactive','a','ACTIVE','2000-01-01',null,'ACTIVE_MEMBER',null),
        ('foreign','foreign','a','ACTIVE','2000-01-01',null,'ACTIVE_MEMBER',null),
        ('wrong-tenant-membership','wrong-tenant-membership','b','ACTIVE','2000-01-01',null,'ACTIVE_MEMBER',null);
      CREATE TABLE "GuardianRelationship" (id text primary key, "tenantId" text, "childPersonId" text, "guardianPersonId" text);
      INSERT INTO "GuardianRelationship" VALUES ('valid-home','a','valid','manual'),('foreign-home','a','valid','foreign'),('inactive-home','a','valid','inactive'),('foreign-link','b','manual','valid');
      INSERT INTO "Team" VALUES
        ('j','a','U17','JUNIOREN',true),('inactive-team','a','Inactive','SENIOREN',false),
        ('old-team','a','Old','AKTIVE',true),('foreign-team','b','Other','FRAUEN',true);
      INSERT INTO "Season" VALUES ('now',true),('old',false);
      INSERT INTO "TeamSeason" VALUES
        ('j-now','j','now','ACTIVE'),('inactive-now','inactive-team','now','ACTIVE'),
        ('old-season','old-team','old','ACTIVE'),('foreign-now','foreign-team','now','ACTIVE');
      INSERT INTO "PlayerSquadMember" VALUES
        ('one','valid','j-now','ACTIVE'),('two','valid','inactive-now','ACTIVE'),
        ('three','valid','old-season','ACTIVE'),('four','valid','foreign-now','ACTIVE'),
        ('five','roster-only','j-now','ACTIVE');
    `);
    await server.start();
    db = new PrismaClient({
      adapter: new PrismaPg({ host: "127.0.0.1", port, user: "postgres", database: "postgres", max: 1 }),
    });
    const finance = ["finance.view", "finance.admin"];
    const ctx = { tenantId: "a", userId: "test", permissionKeys: new Set([...finance, "people.view"]) };
    const readOnly = await contacts(db, ctx);
    expect(readOnly.map(row => row.key)).toEqual(["member:valid", "member:manual"]);
    expect(readOnly[0]).toMatchObject({ groupLabels: ["Junioren"], categories: ["OTHER"], teams: [] });
    expect(readOnly[1]).toMatchObject({ groupLabels: [], teams: [] });
    const withTeams = { ...ctx, permissionKeys: new Set([...ctx.permissionKeys, "teams.view"]) };
    const enriched = await contacts(db, withTeams);
    expect(enriched.map(row => row.key)).toEqual(readOnly.map(row => row.key));
    expect(enriched[0]).toMatchObject({ groupLabels: ["Junioren"], teams: [{ id: "j", name: "U17" }] });
    expect(enriched[1]).toMatchObject({ groupLabels: [], teams: [] });
    expect(await contacts(db, withTeams, [
      "member:roster-only","member:expired","member:future","member:inactive","member:foreign","member:wrong-tenant-membership","member:valid",
    ])).toEqual([enriched[0]]);
    expect(await contacts(db, { ...ctx, permissionKeys: new Set([...finance, "teams.view"]) })).toEqual([]);
    expect(await contacts(db, { ...ctx, tenantId: "b" })).toEqual([]);
    const deniedFamily = await contacts(db, ctx, undefined, true);
    expect(deniedFamily.every(row => row.relatedKeys === undefined)).toBe(true);
    const reviewer = { ...ctx, permissionKeys: new Set([...ctx.permissionKeys,"people.contact.view"]) };
    const authorizedFamily = await contacts(db, reviewer, undefined, true);
    expect(authorizedFamily.map(row=>[row.key,[...(row.relatedKeys??[])].sort()])).toEqual([
      ["member:valid",["member:manual","member:valid"]],
      ["member:manual",["member:manual","member:valid"]],
    ]);
    const denied = await contacts(db, { ...reviewer, deniedPermissionKeys:new Set(["people.contact.view"]) }, undefined,true);
    expect(denied.every(row=>row.relatedKeys===undefined)).toBe(true);
    await expect(contacts(db, { ...ctx, permissionKeys: new Set(["people.view"]) })).rejects.toThrow();
  } finally {
    await db?.$disconnect();
    await server.stop();
    await pg.close();
  }
}, 30000);
