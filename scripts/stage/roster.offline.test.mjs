// Synthetic-only migration classifier. A database name inside PGlite exercises the
// exact guard without a network connection, application client or hosted database.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const readiness = read("./roster-migration-readiness.sql");
const migrations = ["20261226112100_private_roster_plan_drafts", "20261226131500_roster_primary_team"]
  .map(name => {
    const sql = read("../../prisma/migrations/" + name + "/migration.sql").replaceAll("\r\n", "\n");
    return { name, sql, checksum: createHash("sha256").update(sql).digest("hex") };
  });

const setup = `
  CREATE TABLE "Tenant"(id text PRIMARY KEY, key text, status text);
  CREATE TABLE "_prisma_migrations"(migration_name text, checksum text, finished_at timestamp, rolled_back_at timestamp);
  CREATE TABLE "User"(id text PRIMARY KEY);
  CREATE TABLE "Season"(id text PRIMARY KEY);
  CREATE TABLE "TeamSeason"(id text PRIMARY KEY,"seasonId" text);
  CREATE TABLE "PlayerSquadMember"(id text PRIMARY KEY,"teamSeasonId" text,"personId" text,status text);
  INSERT INTO "Tenant" VALUES ('sce-stage-fca','fc-allschwil-stage','ACTIVE');
  INSERT INTO "_prisma_migrations" VALUES ('initial','example',now(),null);
`;
const absent = "ABSENT_CHECK_PREREQUISITES";
const present = "PRESENT_CHECK_DEFINITION";
const review = "REVIEW";

async function inspect(db) {
  await db.exec("BEGIN READ ONLY");
  try {
    const { rows } = await db.query(readiness);
    expect(rows.map(row => row.name)).toEqual(rows.length ? migrations.map(m => m.name) : []);
    return rows.map(row => row.finding);
  } finally { await db.exec("ROLLBACK"); }
}

test("rejects the wrong database and tenant, and distinguishes pending, partial, failed and recorded roster DDL", async () => {
  const source = await PGlite.create();
  let data;
  try {
    await source.exec(setup);
    expect(await inspect(source)).toEqual([]);
    await source.exec("CREATE DATABASE sce_acceptance");
    data = await source.dumpDataDir("none");
  } finally { await source.close(); }

  const db = await PGlite.create({ loadDataDir: data, database: "sce_acceptance" });
  try {
    await db.exec(setup);
    for (const change of ["key='wrong'", "id='elsewhere'", "status='INACTIVE'"]) {
      await db.exec('UPDATE "Tenant" SET ' + change);
      expect(await inspect(db)).toEqual([]);
      await db.exec(`UPDATE "Tenant" SET key='fc-allschwil-stage',id='sce-stage-fca',status='ACTIVE'`);
    }
    await db.exec(`INSERT INTO "Tenant" VALUES ('second','example','ACTIVE')`);
    expect(await inspect(db)).toEqual([]);
    await db.exec(`UPDATE "Tenant" SET status='INACTIVE' WHERE id='second'`);
    expect(await inspect(db)).toEqual([absent, absent]);

    const [draft, primary] = migrations;
    const record = m => db.query("INSERT INTO _prisma_migrations VALUES ($1,$2,now(),null)", [m.name, m.checksum]);
    await db.exec(draft.sql);
    expect(await inspect(db)).toEqual([review, absent]);
    await record(draft);
    expect(await inspect(db)).toEqual([present, absent]);
    await record(primary);
    expect(await inspect(db)).toEqual([present, review]);
    await db.exec(primary.sql);
    expect(await inspect(db)).toEqual([present, present]);
    await db.exec('ALTER TABLE "PlayerSquadMember" DISABLE TRIGGER clear_ended_roster_primary');
    expect(await inspect(db)).toEqual([present, review]);
    await db.exec('ALTER TABLE "PlayerSquadMember" ENABLE TRIGGER clear_ended_roster_primary');
    await db.query("UPDATE _prisma_migrations SET checksum='mismatch' WHERE migration_name=$1", [draft.name]);
    expect(await inspect(db)).toEqual([review, present]);
    await db.query("UPDATE _prisma_migrations SET checksum=$1 WHERE migration_name=$2", [draft.checksum, draft.name]);
    await record(draft);
    expect(await inspect(db)).toEqual([review, present]);
    await db.exec("INSERT INTO _prisma_migrations VALUES ('unfinished','example',null,null)");
    expect(await inspect(db)).toEqual([review, review]);
  } finally { await db.close(); }
}, 45_000);
