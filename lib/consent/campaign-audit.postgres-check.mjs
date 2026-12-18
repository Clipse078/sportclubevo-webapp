import {test} from "node:test";import assert from "node:assert/strict";import {readFile} from "node:fs/promises";import pg from "pg";
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;if(!raw)throw Error("Explicit disposable database required");const url=new URL(raw);if(!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/clubcorner_test")throw Error("Local clubcorner_test only");
test("campaign audit history enforces immutable events exact scope complete metadata and unique requests",async()=>{
 const db=new pg.Client({connectionString:raw});await db.connect();
 const reject=async(work,code="23514")=>{await db.query("SAVEPOINT expected_failure");try{await assert.rejects(work,e=>e.code===code);}finally{await db.query("ROLLBACK TO SAVEPOINT expected_failure");}};
 try{
  await db.query("BEGIN");await db.query("CREATE SCHEMA campaign_audit_ddl_check");await db.query("SET LOCAL search_path TO campaign_audit_ddl_check");
  await db.query('CREATE TABLE "Tenant" ("id" TEXT PRIMARY KEY);CREATE TABLE "Person" ("tenantId" TEXT,"id" TEXT,PRIMARY KEY("tenantId","id"));INSERT INTO "Tenant" VALUES (\'a\'),(\'b\');INSERT INTO "Person" VALUES (\'a\',\'staff\'),(\'b\',\'foreign\')');
  await db.query(await readFile(new URL("../../prisma/migrations/20261215230000_consent_campaign_audit/migration.sql",import.meta.url),"utf8"));
  const insert=(id="one",actor="staff",kind="APPROVED",count=1,ids='["delivery"]',duration="30 minutes")=>db.query('INSERT INTO "ConsentCampaignAuditEvent" ("id","tenantId","campaignKey","kind","requestKey","queueFingerprint","actorPersonId","deliveryIdsJson","deliveryCount","createdAt","validUntil") VALUES ($1::text,\'a\',\'campaign\',$2::text,$1::text,$3,$4,$5::jsonb,$6,CURRENT_TIMESTAMP,CASE WHEN $2::text=\'APPROVED\' THEN CURRENT_TIMESTAMP+$7::interval ELSE NULL END)',[id,kind,"a".repeat(64),actor,ids,count,duration]);
  await insert();
  await reject(()=>insert("one"),"23505");await reject(()=>insert("cross","foreign"),"23503");await reject(()=>insert("invalid","staff","SENT"));
  await reject(()=>insert("too-many","staff","APPROVED",26));await reject(()=>insert("missing-ids","staff","APPROVED",2));await reject(()=>insert("expiry","staff","APPROVED",1,'["delivery"]',"31 minutes"));
  await reject(()=>db.query('UPDATE "ConsentCampaignAuditEvent" SET "actorPersonId"=\'other\' WHERE "id"=\'one\''));
  await reject(()=>db.query('DELETE FROM "ConsentCampaignAuditEvent" WHERE "id"=\'one\''));
  await reject(()=>db.query('TRUNCATE "ConsentCampaignAuditEvent"'));
  await insert("two","staff","CANCELLED");
  const history=await db.query('SELECT "kind" FROM "ConsentCampaignAuditEvent" ORDER BY "id"');assert.deepEqual(history.rows.map(row=>row.kind),["APPROVED","CANCELLED"]);
 }finally{await db.query("ROLLBACK");await db.end();}
});
