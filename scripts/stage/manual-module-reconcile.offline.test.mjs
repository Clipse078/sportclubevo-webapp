// Disposable rehearsal, not an instruction to run on a hosted database.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, afterAll, expect, test } from 'vitest';
import { manualModuleReconcilePlan } from './manual-module-reconcile.mjs';
import { compareModuleEvidence, evidenceSql, moduleSchemaReference } from './manual-module-reference.mjs';
let db, plan, reference;
const run=()=>db.transaction(async tx=>{for(const sql of plan) await tx.exec(sql);});
const migration = name => readFileSync(new URL(`../../prisma/migrations/${name}/migration.sql`,import.meta.url),'utf8');
beforeAll(async()=>{
  reference=await moduleSchemaReference();
  plan=await manualModuleReconcilePlan();
  const source=await PGlite.create();
  let data;
  try { await source.exec('CREATE DATABASE sce_acceptance'); data=await source.dumpDataDir('none'); } finally {await source.close();}
  db=await PGlite.create({loadDataDir:data,database:'sce_acceptance'});
  await db.exec(`
    CREATE TABLE "Tenant"(id text PRIMARY KEY,key text,status text);
    CREATE TABLE "Season"(id text PRIMARY KEY);
    CREATE TABLE "SponsorOrganisation"(id text PRIMARY KEY);
    CREATE TABLE _prisma_migrations (id text PRIMARY KEY, migration_name text, checksum text, finished_at timestamptz, rolled_back_at timestamptz, started_at timestamptz, applied_steps_count int);
    INSERT INTO _prisma_migrations VALUES ('base','base','fake',now(),NULL,now(),1);
    INSERT INTO "Tenant" VALUES ('sce-stage-fca','fc-allschwil-stage','ACTIVE');
  `);
  for(const row of reference.filter(r=>r.name!=='TenantModuleSender'))await db.exec(migration(row.migration));
},45000);
afterAll(async()=>db?.close());
test('foreign tenant blocks; drift blocks; successful exact repair records six without replay and creates empty sender exactly once',async()=>{
  expect((await db.query(evidenceSql)).rows.filter(x=>x.definition).length).toBe(6);
  await db.exec(`INSERT INTO "Tenant" VALUES ('foreign','foreign','ACTIVE')`);
  await expect(run()).rejects.toThrow(/Manual module reconciliation blocked/);
  await db.exec(`UPDATE "Tenant" SET status='INACTIVE' WHERE id='foreign'`);
  await db.exec(`ALTER TABLE "ClubOperation" ADD COLUMN "unexpected" text`);
  await expect(run()).rejects.toThrow(/Manual module reconciliation blocked/);
  expect((await db.query('SELECT count(*)::int AS n FROM _prisma_migrations')).rows[0].n).toBe(1);
  await db.exec(`ALTER TABLE "ClubOperation" DROP COLUMN "unexpected"`);
  // Table grants, column grants, and changed default privileges each fail
  // closed. A rollback must preserve the six tables and leave no sender.
  for (const grant of [
    'GRANT SELECT ON "SponsorPrivateDocument" TO PUBLIC',
    'GRANT SELECT (id) ON "ClubOperation" TO PUBLIC',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO PUBLIC',
  ]) {
    await expect(db.transaction(async tx=>{
      await tx.exec(grant);
      for(const sql of plan) await tx.exec(sql);
    })).rejects.toThrow(/Manual module reconciliation blocked/);
    expect((await db.query('SELECT count(*)::int AS n FROM _prisma_migrations')).rows[0].n).toBe(1);
    expect((await db.query(`SELECT to_regclass('public."TenantModuleSender"') IS NULL AS absent`)).rows[0].absent).toBe(true);
  }
  await run();
  const actual=(await db.query(evidenceSql)).rows;
  expect(compareModuleEvidence(reference,actual).every(x=>x.classification==='EXACT_DEFINITION')).toBe(true);
  expect((await db.query('SELECT count(*)::int AS n FROM _prisma_migrations')).rows[0].n).toBe(8);
  expect((await db.query('SELECT count(*)::int AS n FROM "TenantModuleSender"')).rows[0].n).toBe(0);
  await expect(run()).rejects.toThrow(/Manual module reconciliation blocked/);
  expect((await db.query('SELECT count(*)::int AS n FROM _prisma_migrations')).rows[0].n).toBe(8);
},45000);
