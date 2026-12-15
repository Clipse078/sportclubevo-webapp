import {test} from "node:test";import assert from "node:assert/strict";import {readFile} from "node:fs/promises";import pg from "pg";
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;if(!raw)throw Error("Explicit disposable database required");const url=new URL(raw);if(!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/clubcorner_test")throw Error("Local clubcorner_test only");
test("self-contact routes enforce tenant/policy bindings, bounded validity and deletion safety",async()=>{
 const db=new pg.Client({connectionString:raw});await db.connect();
 const reject=async(work,code)=>{await db.query("SAVEPOINT expected_failure");try{await assert.rejects(work,e=>e.code===code);}finally{await db.query("ROLLBACK TO SAVEPOINT expected_failure");}};
 try{
  await db.query("BEGIN");await db.query("CREATE SCHEMA self_route_ddl_check");await db.query("SET LOCAL search_path TO self_route_ddl_check");
  await db.query('CREATE TABLE "Tenant" ("id" TEXT PRIMARY KEY); CREATE TABLE "Person" ("tenantId" TEXT,"id" TEXT,PRIMARY KEY("tenantId","id")); CREATE TABLE "PersonConsentTemplateVersion" ("tenantId" TEXT,"id" TEXT,"wordingHash" VARCHAR(64),PRIMARY KEY("tenantId","id","wordingHash")); CREATE TABLE "PersonConsentAuthorityPolicyVersion" ("tenantId" TEXT,"id" TEXT,"wordingHash" VARCHAR(64),PRIMARY KEY("tenantId","id","wordingHash"))');
  await db.query('INSERT INTO "Tenant" VALUES (\'a\'),(\'b\'); INSERT INTO "Person" VALUES (\'a\',\'self\'),(\'a\',\'reviewer\'),(\'b\',\'foreign\')');
  await db.query('INSERT INTO "PersonConsentTemplateVersion" VALUES ($1,$2,$3)',["a","template","a".repeat(64)]);await db.query('INSERT INTO "PersonConsentAuthorityPolicyVersion" VALUES ($1,$2,$3)',["a","policy","b".repeat(64)]);
  await db.query(await readFile(new URL("../../prisma/migrations/20261215210000_consent_self_recipient_routes/migration.sql",import.meta.url),"utf8"));
  const insert=(subject="self",reviewer="reviewer",duration="7 days",hash="a".repeat(64))=>db.query('INSERT INTO "ConsentSelfRecipientRoute" ("tenantId","subjectPersonId","reviewedByPersonId","templateVersionId","wordingHash","policyVersionId","policyWordingHash","contactFingerprint","reason","reviewedAt","validUntil") VALUES (\'a\',$1,$2,\'template\',$3,\'policy\',$4,$5,\'Synthetic independent response/contact review\',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP+$6::interval)',[subject,reviewer,hash,"b".repeat(64),"c".repeat(64),duration]);
  await reject(()=>insert("foreign"),"23503");await reject(()=>insert("self","foreign"),"23503");await reject(()=>insert("self","reviewer","8 days"),"23514");await reject(()=>insert("self","reviewer","7 days","d".repeat(64)),"23503");
  await insert();await reject(()=>insert(),"23505");await reject(()=>db.query('DELETE FROM "Person" WHERE "tenantId"=\'a\' AND "id"=\'self\''),"23503");
  await db.query('UPDATE "ConsentSelfRecipientRoute" SET "revokedAt"=CURRENT_TIMESTAMP');const rows=await db.query('SELECT count(*)::int AS count FROM "ConsentSelfRecipientRoute" WHERE "revokedAt" IS NULL');assert.equal(rows.rows[0].count,0);
 }finally{await db.query("ROLLBACK");await db.end();}
});
