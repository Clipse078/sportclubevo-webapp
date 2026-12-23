import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import pg from "pg";
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;
if(!raw)throw Error("Explicit disposable database required");
const url=new URL(raw);
if(!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/clubcorner_test")throw Error("Local clubcorner_test only");
test("outbox migration enforces tenant scope uniqueness bounded retries and deletion safety",async t=>{
 const db=new pg.Client({connectionString:raw});await db.connect();
 const insert=(id,tenant,invitation,dedupe,state="PREPARED",attempts=0)=>db.query('INSERT INTO "ConsentInvitationDelivery" ("id","tenantId","invitationId","dedupeKey","createdByPersonId","updatedAt","expiresAt","state","attempts") VALUES ($1,$2,$3,$4,$5,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP+INTERVAL \'7 days\',$6,$7)',[id,tenant,invitation,dedupe,"synthetic-actor",state,attempts]);
 const rejects=async(work,code)=>{await db.query("SAVEPOINT expected_failure");try{await assert.rejects(work,error=>error.code===code);}finally{await db.query("ROLLBACK TO SAVEPOINT expected_failure");await db.query("RELEASE SAVEPOINT expected_failure");}};
 try{
  await db.query("BEGIN");
  await db.query('CREATE SCHEMA consent_outbox_ddl_check');
  await db.query('SET LOCAL search_path TO consent_outbox_ddl_check');
  await db.query('CREATE TABLE "Tenant" ("id" TEXT PRIMARY KEY)');
  await db.query('CREATE TABLE "PersonConsentInvitationLink" ("id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),UNIQUE("tenantId","id"))');
  await db.query('INSERT INTO "Tenant" VALUES (\'a\'),(\'b\')');
  await db.query('INSERT INTO "PersonConsentInvitationLink" VALUES (\'one\',\'a\'),(\'two\',\'a\'),(\'foreign\',\'b\')');
  await db.query(await readFile(new URL("../../prisma/migrations/20261215160000_consent_invitation_delivery/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261215170000_consent_campaign_review/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261215180000_consent_campaign_cancellation/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261215190000_consent_reminder_rounds/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261215200000_consent_provider_checks/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261215220000_consent_campaign_preparation/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261223110000_consent_sent_recipient_evidence/migration.sql",import.meta.url),"utf8"));
  await insert("first","a","one","a".repeat(64));
  await t.test("recipient evidence requires a confirmed send and old rows remain readable",async()=>{
   assert.equal((await db.query('SELECT "sentRecipientEnvelope" FROM "ConsentInvitationDelivery" WHERE "id"=\'first\'')).rows[0].sentRecipientEnvelope,null);
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "sentRecipientEnvelope"=$1 WHERE "id"=\'first\'',['synthetic-envelope']),"23514");
   await db.query("SAVEPOINT sent_recipient_evidence");
   try {
    await db.query('UPDATE "ConsentInvitationDelivery" SET "state"=\'SENT\',"sentAt"=CURRENT_TIMESTAMP,"providerMessageId"=\'synthetic-provider-id\',"sentRecipientEnvelope"=$1 WHERE "id"=\'first\'',['synthetic-envelope']);
    assert.equal((await db.query('SELECT "sentRecipientEnvelope" FROM "ConsentInvitationDelivery" WHERE "id"=\'first\'')).rows[0].sentRecipientEnvelope,"synthetic-envelope");
    await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "state"=\'UNCERTAIN\' WHERE "id"=\'first\''),"23514");
    await db.query('UPDATE "ConsentInvitationDelivery" SET "sentRecipientEnvelope"=NULL WHERE "id"=\'first\'');
   } finally {await db.query("ROLLBACK TO SAVEPOINT sent_recipient_evidence");await db.query("RELEASE SAVEPOINT sent_recipient_evidence");}
  });
  await t.test("duplicate campaign fingerprint and duplicate invitation are rejected",async()=>{
   await rejects(()=>insert("duplicate-key","a","two","a".repeat(64)),"23505");
   await rejects(()=>insert("duplicate-link","a","one","b".repeat(64)),"23505");
  });
  await t.test("foreign tenant invitation and missing tenant are rejected",async()=>{
   await rejects(()=>insert("cross-tenant","a","foreign","c".repeat(64)),"23503");
   await rejects(()=>insert("missing","missing","two","d".repeat(64)),"23503");
  });
  await t.test("invalid state and retry counts are rejected",async()=>{
   await rejects(()=>insert("invalid-state","a","two","e".repeat(64),"UNKNOWN"),"23514");
   for(const attempts of [-1,4])await rejects(()=>insert("invalid-attempts","a","two","f".repeat(64),"PREPARED",attempts),"23514");
  });
  await t.test("referenced invitation and tenant cannot be deleted",async()=>{
   await rejects(()=>db.query('DELETE FROM "PersonConsentInvitationLink" WHERE "id"=\'one\''),"23503");
   await rejects(()=>db.query('DELETE FROM "Tenant" WHERE "id"=\'a\''),"23503");
  });
  await t.test("review metadata must be complete and the reviewer is recorded",async()=>{
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "reviewFingerprint"=$1 WHERE "id"=\'first\'',['a'.repeat(64)]),"23514");
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "reviewedAt"=CURRENT_TIMESTAMP,"reviewedByPersonId"=\'staff\' WHERE "id"=\'first\''),"23514");
   await db.query('UPDATE "ConsentInvitationDelivery" SET "reviewFingerprint"=$1,"reviewedAt"=CURRENT_TIMESTAMP,"reviewedByPersonId"=\'staff\' WHERE "id"=\'first\'',['a'.repeat(64)]);
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "reviewedAt"=NULL WHERE "id"=\'first\''),"23514");
  });
  await t.test("cancellation metadata requires an actor timestamp and cancelled state",async()=>{
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "cancelledAt"=CURRENT_TIMESTAMP WHERE "id"=\'first\''),"23514");
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "cancelledAt"=CURRENT_TIMESTAMP,"cancelledByPersonId"=\'staff\' WHERE "id"=\'first\''),"23514");
   await db.query("SAVEPOINT cancelled_state");
   await db.query('UPDATE "ConsentInvitationDelivery" SET "state"=\'CANCELLED\',"cancelledAt"=CURRENT_TIMESTAMP,"cancelledByPersonId"=\'staff\',"envelopeJson"=\'{}\' WHERE "id"=\'first\'');
   assert.equal((await db.query('SELECT "state" FROM "ConsentInvitationDelivery" WHERE "id"=\'first\'')).rows[0].state,"CANCELLED");
   await db.query("ROLLBACK TO SAVEPOINT cancelled_state");
  });
  await t.test("reminder rounds bind the tenant original and distinct renewed invitation",async()=>{
   await db.query("SAVEPOINT reminder_rounds");
   await insert("reminder","a","two","b".repeat(64));
   await db.query('UPDATE "ConsentInvitationDelivery" SET "reminderOfInvitationId"=\'one\',"campaignKey"=\'round-one\' WHERE "id"=\'reminder\'');
   await db.query('INSERT INTO "PersonConsentInvitationLink" VALUES (\'third\',\'a\')');
   await insert("duplicate-round","a","third","c".repeat(64));
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "reminderOfInvitationId"=\'one\',"campaignKey"=\'round-one\' WHERE "id"=\'duplicate-round\''),"23505");
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "reminderOfInvitationId"=\'foreign\',"campaignKey"=\'other\' WHERE "id"=\'duplicate-round\''),"23503");
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "reminderOfInvitationId"=\'two\' WHERE "id"=\'reminder\''),"23514");
   await db.query('UPDATE "ConsentInvitationDelivery" SET "reminderOfInvitationId"=\'one\',"campaignKey"=\'round-two\' WHERE "id"=\'duplicate-round\'');
   await db.query("ROLLBACK TO SAVEPOINT reminder_rounds");
  });
  await t.test("provider feedback metadata cannot be partial or use an unknown state",async()=>{
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "providerCheckState"=\'ALLOWED\' WHERE "id"=\'first\''),"23514");
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "providerCheckState"=\'UNSAFE\',"providerCheckReason"=\'TEST\',"providerCheckedAt"=CURRENT_TIMESTAMP WHERE "id"=\'first\''),"23514");
   await db.query('UPDATE "ConsentInvitationDelivery" SET "providerCheckState"=\'UNKNOWN\',"providerCheckReason"=\'PROVIDER_UNAVAILABLE\',"providerCheckedAt"=CURRENT_TIMESTAMP WHERE "id"=\'first\'');
  });
  await t.test("preparation markers must be complete bounded and campaign-bound",async()=>{
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "preparationSize"=2 WHERE "id"=\'first\''),"23514");
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "preparationFingerprint"=$1,"preparationSize"=2 WHERE "id"=\'first\'',['a'.repeat(64)]),"23514");
   for(const size of [0,26])await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "campaignKey"=\'campaign\',"preparationFingerprint"=$1,"preparationSize"=$2 WHERE "id"=\'first\'',['a'.repeat(64),size]),"23514");
   await rejects(()=>db.query('UPDATE "ConsentInvitationDelivery" SET "campaignKey"=\'campaign\',"preparationFingerprint"=\'bad\',"preparationSize"=2 WHERE "id"=\'first\''),"23514");
   await db.query('UPDATE "ConsentInvitationDelivery" SET "campaignKey"=\'campaign\',"preparationFingerprint"=$1,"preparationSize"=2 WHERE "id"=\'first\'',['a'.repeat(64)]);
  });
  await t.test("ciphertext and changes disappear on transaction rollback",async()=>{
   await db.query("SAVEPOINT preparation");
   await insert("rolled-back","a","two","b".repeat(64));
   await db.query("ROLLBACK TO SAVEPOINT preparation");
   assert.equal((await db.query('SELECT count(*)::int AS count FROM "ConsentInvitationDelivery"')).rows[0].count,1);
  });
 }finally{await db.query("ROLLBACK").catch(()=>{});await db.end();}
});
