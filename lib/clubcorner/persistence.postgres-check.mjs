import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFile} from 'node:fs/promises';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import pg from 'pg';
registerHooks({resolve(s,c,next){return next(s==='./resolve-existing'?new URL('./resolve-existing.ts',c.parentURL).href:s,c);}});
const {persistClubcornerPersonIdentities:run}=await import('./persist-person-identities.ts');
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;
if(!raw)throw Error('Explicit local CI database URL required');
const url=new URL(raw);
if(!['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/clubcorner_test')throw Error('Only disposable local clubcorner_test is allowed');
const prefix='cc-'+crypto.randomUUID();
const ctx={tenantId:prefix,actorUserId:prefix,clubNumber:'3502'};
const record=(o={})=>({personId:'001',firstName:'Synthetic',lastName:'Integration',birthDate:'2000-01-01',passNumber:'00042',...o});
test('PostgreSQL commit replay rollback concurrency tenant constraints and pass fill',async()=>{
 const pool=new pg.Pool({connectionString:raw}),db=new PrismaClient({adapter:new PrismaPg(pool)});
 try{
  await db.tenant.createMany({data:[{id:prefix,key:prefix,name:'Synthetic CI'},{id:prefix+'-other',key:prefix+'-other',name:'Other CI'}]});
  await db.user.create({data:{id:prefix,email:prefix+'@example.invalid',passwordHash:'DISABLED-CI-ONLY',firstName:'Synthetic',lastName:'Actor',isActive:false}});
  const review=await run(db,ctx,[record()]);assert.equal(review.committed,false);assert.equal(await db.person.count({where:{tenantId:prefix}}),0);
  const results=await Promise.all([run(db,ctx,[record()],review.digest),run(db,ctx,[record()],review.digest)]);
  assert.ok(results.every(r=>r.committed));assert.equal(results.filter(r=>r.replayed).length,1);
  assert.equal(await db.person.count({where:{tenantId:prefix}}),1);
  assert.equal(await db.clubcornerImportRun.count({where:{tenantId:prefix}}),1);
  assert.equal(await db.auditLog.count({where:{tenantId:prefix}}),1);
  const person=await db.person.findFirstOrThrow({where:{tenantId:prefix}});
  assert.equal(person.userId,null);assert.equal(person.isPlayer,false);
  await assert.rejects(db.personExternalIdentity.create({data:{tenantId:prefix+'-other',personId:person.id,source:'CLUBCORNER:3502',externalPersonId:'cross-tenant'}}));
  const failedCtx={...ctx,actorUserId:prefix+'-missing'},failedRow=record({personId:'2',lastName:'Rollback',passNumber:'43'});
  const before=await run(db,failedCtx,[failedRow]);await assert.rejects(run(db,failedCtx,[failedRow],before.digest));
  assert.equal(await db.person.count({where:{tenantId:prefix,lastName:'Rollback'}}),0);
  assert.equal(await db.personExternalIdentity.count({where:{tenantId:prefix,externalPersonId:'2'}}),0);
  assert.equal(await db.clubcornerImportRun.count({where:{tenantId:prefix}}),1);
  const blank=record({personId:'3',lastName:'Pass fill',passNumber:null}),blankReview=await run(db,ctx,[blank]);
  await run(db,ctx,[blank],blankReview.digest);
  const filled={...blank,passNumber:'44'},fillReview=await run(db,ctx,[filled]);await run(db,ctx,[filled],fillReview.digest);
  assert.equal((await db.personExternalIdentity.findUniqueOrThrow({where:{tenantId_source_externalPersonId:{tenantId:prefix,source:'CLUBCORNER:3502',externalPersonId:'3'}}})).passNumber,'44');
 }finally{
  await db.auditLog.deleteMany({where:{tenantId:{in:[prefix,prefix+'-other']}}});
  await db.tenant.deleteMany({where:{id:{in:[prefix,prefix+'-other']}}});
  await db.user.deleteMany({where:{id:prefix}});
  await db.$disconnect();await pool.end();
 }
});
test('migration SQL enforces the composite tenant/person FK',async()=>{
 const client=new pg.Client({connectionString:raw});await client.connect();
 try{
  await client.query('BEGIN');
  await client.query('CREATE SCHEMA clubcorner_migration_probe');
  await client.query('SET LOCAL search_path TO clubcorner_migration_probe');
  await client.query('CREATE TABLE "Tenant" ("id" TEXT PRIMARY KEY); CREATE TABLE "Person" ("id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL)');
  await client.query(await readFile(new URL('../../prisma/migrations/20261214150000_clubcorner_identity_foundation/migration.sql',import.meta.url),'utf8'));
  await client.query('INSERT INTO "Tenant" VALUES (\'a\'),(\'b\'); INSERT INTO "Person" VALUES (\'p\',\'a\')');
  await client.query('SAVEPOINT invalid_link');
  await assert.rejects(client.query('INSERT INTO "PersonExternalIdentity" ("id","tenantId","personId","source","externalPersonId","updatedAt") VALUES (\'i\',\'b\',\'p\',\'test\',\'x\',NOW())'));
  await client.query('ROLLBACK TO SAVEPOINT invalid_link');
  await client.query('INSERT INTO "PersonExternalIdentity" ("id","tenantId","personId","source","externalPersonId","updatedAt") VALUES (\'i\',\'a\',\'p\',\'test\',\'x\',NOW())');
 }finally{await client.query('ROLLBACK');await client.end();}
});
