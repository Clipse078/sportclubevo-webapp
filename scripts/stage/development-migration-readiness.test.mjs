// Never use a hosted database for this rehearsal.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { disposable } from './offline-db.mjs';
import { developmentMigrationRepairPlan } from './development-migration-repair.mjs';

const names = ['20261224173000_development_order', '20261225064000_development_priorities'];
const source = name => readFileSync(new URL(`../../prisma/migrations/${name}/migration.sql`, import.meta.url), 'utf8');
const checksum = name => createHash('sha256').update(source(name)).digest('hex');
// The identity predicate is exercised separately; substitute ONLY the database name
// for this disposable local engine (PGlite's database is named 'postgres').
const diagnostic = readFileSync(new URL('./development-migration-readiness.sql', import.meta.url), 'utf8');
const fixture = `CREATE TABLE "Tenant" (id text PRIMARY KEY, key text, status text);
INSERT INTO "Tenant" VALUES ('sce-stage-fca','fc-allschwil-stage','ACTIVE');
CREATE TYPE "TaskPriority" AS ENUM ('LOW','NORMAL','HIGH','URGENT');
CREATE TABLE "ClubStrategy" (id text PRIMARY KEY, "tenantId" text);
CREATE TABLE "Target" (id text PRIMARY KEY, "tenantId" text);
INSERT INTO "ClubStrategy" VALUES ('fiction-s','sce-stage-fca');
INSERT INTO "Target" VALUES ('fiction-t','sce-stage-fca');
CREATE TABLE _prisma_migrations (migration_name text, checksum text, finished_at timestamptz, rolled_back_at timestamptz, id text, started_at timestamptz, applied_steps_count int);
INSERT INTO _prisma_migrations (migration_name,checksum,finished_at,rolled_back_at) VALUES ('base','fiction',now(),NULL);`;
async function withDb(fn) { const db = await disposable(fixture); try { await fn(db); } finally { await db.close(); } }
async function results(db) { const [{db: name}] = (await db.query('SELECT current_database() AS db')).rows; return (await db.query(diagnostic.replace("current_database() = 'sce_acceptance'", `current_database() = '${name}'`))).rows.map(r => r.result); }
async function apply(db, name) { await db.exec(source(name)); await db.query('INSERT INTO _prisma_migrations (migration_name,checksum,finished_at,rolled_back_at) VALUES ($1,$2,now(),NULL)', [name,checksum(name)]); }
const absent = 'ABSENT_CHECK_PREREQUISITES', present = 'PRESENT_CHECK_DEFINITION', review = 'REVIEW';
test('only an isolated tenant with complete prerequisites can be considered; exact migration defaults preserve existing records', () => withDb(async db => {
  assert.deepEqual((await db.query(diagnostic)).rows, []);
  assert.deepEqual(await results(db), [absent,absent]);
  await db.exec(`INSERT INTO "Tenant" VALUES ('sce-acceptance-tenant-alpha','sce-acceptance-club-alpha','ACTIVE'), ('sce-acceptance-tenant-beta','sce-acceptance-club-beta','ACTIVE'), ('sce-acceptance-tenant-attention','sce-acceptance-club-attention','ACTIVE')`);
  assert.deepEqual(await results(db), [absent,absent]);
  await apply(db,names[0]); await apply(db,names[1]);
  assert.deepEqual(await results(db), [present,present]);
  assert.deepEqual((await db.query('SELECT id, priority, lifecycle FROM "ClubStrategy"')).rows,[{id:'fiction-s',priority:'NORMAL',lifecycle:null}]);
  assert.deepEqual((await db.query('SELECT id, priority FROM "Target"')).rows,[{id:'fiction-t',priority:'NORMAL'}]);
  await db.exec(`INSERT INTO "Tenant" VALUES ('other','other','ACTIVE')`);
  assert.deepEqual(await results(db), []);
}));
test('partial unrecorded schema, mismatched checksum and altered definitions never suggest a replay', () => withDb(async db => {
  await db.exec(`ALTER TABLE "Target" ADD COLUMN priority "TaskPriority" NOT NULL DEFAULT 'NORMAL'`);
  assert.deepEqual(await results(db), [absent,review]);
  await apply(db,names[0]); await apply(db,names[1]);
  assert.deepEqual(await results(db), [present,present]);
  await db.exec(`ALTER TABLE "Target" ALTER COLUMN priority SET DEFAULT 'HIGH'`);
  assert.deepEqual(await results(db), [present,review]);
  await db.query(`UPDATE _prisma_migrations SET checksum='wrong' WHERE migration_name=$1`,[names[0]]);
  assert.deepEqual(await results(db), [review,review]);
}));
test('unfinished migration blocks both', () => withDb(async db => {
  await db.exec(`INSERT INTO _prisma_migrations (migration_name,checksum,finished_at,rolled_back_at) VALUES ('unfinished','fiction',NULL,NULL)`);
  assert.deepEqual(await results(db),[review,review]);
}));

test('atomic operator plan rejects the local identity; disposable rehearsal applies once and rejects replay', () => withDb(async db => {
  const plan=developmentMigrationRepairPlan();
  const run= async statements => { await db.exec('BEGIN'); try { for (const statement of statements) await db.exec(statement); await db.exec('COMMIT'); } catch (error) { await db.exec('ROLLBACK'); throw error; } };
  await assert.rejects(run(plan),/readiness check failed/);
  assert.deepEqual(await results(db),[absent,absent]);
  const [{db: name}]=(await db.query('SELECT current_database() AS db')).rows;
  const localPlan=plan.map(sql=>sql.replace("current_database() = 'sce_acceptance'",`current_database() = '${name}'`));
  await run(localPlan);
  assert.deepEqual(await results(db),[present,present]);
  await assert.rejects(run(localPlan),/readiness check failed/);
  assert.deepEqual(await results(db),[present,present]);
}));
