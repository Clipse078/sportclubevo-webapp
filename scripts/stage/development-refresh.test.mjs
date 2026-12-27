import test from 'node:test';
import assert from 'node:assert/strict';
import { developmentRefreshPlan } from './development-refresh.mjs';
import { disposable } from './offline-db.mjs';
const snapshot={strategies:[{n:1,priority:'HIGH',lifecycle:'Aktiv'}],targets:[{n:1,category:'GOVERNANCE',status:'ACTIVE',period:'SEASON',priority:'NORMAL'}],meetings:[{n:1,status:'PLANNED'}],tasks:[{n:1,status:'OPEN',priority:'URGENT',target:1,meeting:null}],links:[{strategy:1,target:1,position:1}]};
const schema=`CREATE TABLE "Tenant" (id text,key text,status text);
CREATE TABLE "ClubStrategy" (id text PRIMARY KEY,"tenantId" text,title text,priority text,lifecycle text,"updatedAt" timestamptz);
CREATE TABLE "Target" (id text PRIMARY KEY,"tenantId" text,title text,category text,status text,period text,priority text,"updatedAt" timestamptz);
CREATE TABLE "Meeting" (id text PRIMARY KEY,"tenantId" text,slug text,title text,status text,"meetingDate" timestamptz,"updatedAt" timestamptz);
CREATE TABLE "Task" (id text PRIMARY KEY,"tenantId" text,title text,status text,priority text,"contextType" text,"contextId" text,"dueAt" timestamptz,"completedAt" timestamptz,"updatedAt" timestamptz);
CREATE TABLE "ClubStrategyFocusTarget" (id text PRIMARY KEY,"tenantId" text,"clubStrategyId" text REFERENCES "ClubStrategy", "targetId" text REFERENCES "Target","sortOrder" int,"createdAt" timestamptz);
INSERT INTO "Tenant" VALUES ('sce-stage-fca','fc-allschwil-stage','ACTIVE');`;
async function execute(db, statements) { return db.transaction(async tx=> { for(const sql of statements) await tx.exec(sql); }); }
test('strict whitelist forbids source text, malformed ordinals and dangling links',()=>{
 for(const mutate of [s=>s.meetings[0].title='personal',s=>s.targets[0].priority='unknown',s=>s.tasks[0].target=2,s=>s.links.push(s.links[0]),s=>s.strategies[0].n=2,s=>s.tasks[0].meeting=1]) {
  const s=structuredClone(snapshot); mutate(s); assert.throws(()=>developmentRefreshPlan(s), /Invalid anonymous/);
 }
});
test('true identity guard refuses disposable DB before any insert',async()=>{
 const db=await disposable(schema); try {await assert.rejects(execute(db,developmentRefreshPlan(snapshot)),/Wrong isolated/); assert.equal((await db.query('SELECT count(*)::int c FROM "Meeting"')).rows[0].c,0);} finally {await db.close();}
});
test('rehearsal only: atomic apply, linked entities, no overwrite, no replay',async()=>{
 const db=await disposable(schema); try {
 const local=(await db.query('SELECT current_database() AS db')).rows[0].db;
 const plan=developmentRefreshPlan(snapshot).map(s=>s.replaceAll("current_database() <> 'sce_acceptance'",`current_database() <> '${local}'`));
 await execute(db,plan);
 const r=(await db.query('SELECT t."contextId",g.id,g.title FROM "Task" t JOIN "Target" g ON t."contextId"=g.id')).rows[0];
 assert.equal(r.title,'STAGE · Ziel 001'); assert.equal(r.contextId,r.id);
 await assert.rejects(execute(db,plan),/namespace already in use/);
 assert.equal((await db.query('SELECT count(*)::int c FROM "Meeting"')).rows[0].c,1);
 } finally {await db.close();}
});

test('source projection never exports raw ids/title, private meetings or other tenants',async()=>{
 const {readFileSync}=await import('node:fs');
 const db=await disposable(schema+`
 ALTER TABLE "ClubStrategy" ADD COLUMN "scopeType" text;
 ALTER TABLE "Target" ADD COLUMN "visibilityScope" text;
 ALTER TABLE "Meeting" ADD COLUMN "visibilityScope" text;
 ALTER TABLE "Task" ADD COLUMN "visibilityScope" text;
 INSERT INTO "Tenant" VALUES ('live-fca','fc-allschwil','ACTIVE'),('other','different','ACTIVE');
 INSERT INTO "ClubStrategy" (id,"tenantId",title,priority,lifecycle,"scopeType") VALUES ('private-id','live-fca','never export','NORMAL','Aktiv','CLUB'),('other-s','other','other tenant','HIGH','Aktiv','CLUB');
 INSERT INTO "Target" (id,"tenantId",title,category,status,period,priority,"visibilityScope") VALUES ('secret-goal','live-fca','private title','GOVERNANCE','ACTIVE','SEASON','NORMAL','RESTRICTED'),('private-goal','live-fca','private excluded','GOVERNANCE','ACTIVE','SEASON','NORMAL','PRIVATE');
 INSERT INTO "Meeting" (id,"tenantId",title,status,"visibilityScope") VALUES ('public-id','live-fca','never export title','PLANNED','RESTRICTED'),('private-id','live-fca','private content','COMPLETED','PRIVATE');
 INSERT INTO "Task" (id,"tenantId",title,status,priority,"visibilityScope","contextType","contextId") VALUES ('task-id','live-fca','secret task','OPEN','HIGH','CLUB','TARGET','secret-goal'),('private-task','live-fca','secret task','OPEN','HIGH','ASSIGNEES_ONLY',NULL,NULL),('foreign-task','other','secret task','OPEN','HIGH','CLUB',NULL,NULL);
 INSERT INTO "ClubStrategyFocusTarget" (id,"tenantId","clubStrategyId","targetId","sortOrder") VALUES ('link-id','live-fca','private-id','secret-goal',0);
 `);
 try {
  const local=(await db.query('SELECT current_database() AS db')).rows[0].db;
  const sql=readFileSync(new URL('./development-refresh-source.sql',import.meta.url),'utf8').replace("current_database() = 'neondb'",`current_database() = '${local}'`);
  assert.equal((await db.query(sql)).rows.length,0);
  await db.transaction(async tx=>{
   await tx.exec('SET TRANSACTION READ ONLY');
   const r=(await tx.query(sql)).rows[0].snapshot;
   assert.equal(r.strategies.length,1); assert.equal(r.targets.length,1); assert.equal(r.meetings.length,1); assert.equal(r.tasks.length,1); assert.equal(r.links.length,1);
   assert.equal(r.tasks[0].target,1); assert.equal(r.links[0].target,1);
   assert.doesNotMatch(JSON.stringify(r),/private|secret|never export|other tenant|public-id|task-id/);
   assert.doesNotThrow(()=>developmentRefreshPlan(r));
  });
 } finally {await db.close();}
});
