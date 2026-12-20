import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import pg from "pg";
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;
if(!raw)throw Error("Explicit disposable database required");
const url=new URL(raw);
if(!["127.0.0.1","localhost"].includes(url.hostname)||url.pathname!=="/clubcorner_test")throw Error("Local clubcorner_test only");
test("consent DDL enforces tenant bindings immutable history and approval lifecycle",async t=>{
 const db=new pg.Client({connectionString:raw});await db.connect();
 const hash="a".repeat(64),otherHash="b".repeat(64);
 const rejected=async(sql,values=[])=>{
  await db.query("SAVEPOINT rejection");
  try{await assert.rejects(()=>db.query(sql,values));}finally{await db.query("ROLLBACK TO SAVEPOINT rejection");await db.query("RELEASE SAVEPOINT rejection");}
 };
 const template=async(id,tenant="a")=>db.query('INSERT INTO "PersonConsentTemplateVersion" ("id","tenantId","locale","wordingJson","wordingHash") VALUES ($1,$2,$3,$4,$5)',[id,tenant,"de",'{"synthetic":true}',hash]);
 const approve=async(id,person="actor")=>db.query('UPDATE "PersonConsentTemplateVersion" SET "status"=\'APPROVED\',"approvedByPersonId"=$2,"approvedAt"=CURRENT_TIMESTAMP WHERE "id"=$1',[id,person]);
 const authority=async(id,templateId="v1",tenant="a",subject="child",actor="actor",wordingHash=hash)=>db.query('INSERT INTO "PersonConsentAuthorityEvidence" ("id","tenantId","subjectPersonId","actorPersonId","templateVersionId","wordingHash","authorityPolicyId","verificationMethod","verificationReferenceHash","verifiedAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,CURRENT_TIMESTAMP)',[id,tenant,subject,actor,templateId,wordingHash,"policy-v1","synthetic-test",otherHash]);
 const decisionSql='INSERT INTO "PersonConsentDecision" ("id","tenantId","personId","category","sequence","templateVersionId","wordingHash","authorityEvidenceId","decision","requestKey") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)';
 const values=(id,patch={})=>{const v={id,tenant:"a",person:"child",category:"WEBSITE_GROUP_PHOTOS",sequence:1,template:"v1",hash,evidence:"proof",decision:"GRANTED",request:id,...patch};return [v.id,v.tenant,v.person,v.category,v.sequence,v.template,v.hash,v.evidence,v.decision,v.request];};
 try{
  await db.query("BEGIN");
  await db.query('CREATE SCHEMA consent_ddl_exercise');
  await db.query('SET LOCAL search_path TO consent_ddl_exercise');
  await db.query('CREATE TABLE "Tenant" ("id" TEXT PRIMARY KEY)');
  await db.query('CREATE TABLE "Person" ("id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL REFERENCES "Tenant"("id"),UNIQUE("tenantId","id"))');
  await db.query('INSERT INTO "Tenant" VALUES (\'a\'),(\'b\')');
  await db.query('INSERT INTO "Person" VALUES (\'child\',\'a\'),(\'sibling\',\'a\'),(\'actor\',\'a\'),(\'foreign\',\'b\')');
  const migration=await readFile(new URL("../../prisma/migrations/20261214210000_person_consent_history/migration.sql",import.meta.url),"utf8");
  await db.query(migration);
  await db.query(await readFile(new URL("../../prisma/migrations/20261214220000_consent_invitation_links/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261214230000_consent_proof_validity/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261215000000_consent_email_challenges/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261215003000_consent_authority_declarations/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261215010000_consent_receipts/migration.sql",import.meta.url),"utf8"));
  await db.query(await readFile(new URL("../../prisma/migrations/20261215020000_consent_public_runtime/migration.sql",import.meta.url),"utf8"));
  await t.test("templates start as drafts and require a same-tenant approver",async()=>{
   await template("v1");await template("v2");await template("foreign-v","b");
   await rejected('INSERT INTO "PersonConsentTemplateVersion" ("id","tenantId","locale","wordingJson","wordingHash","status","approvedByPersonId","approvedAt") VALUES (\'bypass\',\'a\',\'de\',\'{}\',$1,\'APPROVED\',\'actor\',CURRENT_TIMESTAMP)',[hash]);
   await rejected('UPDATE "PersonConsentTemplateVersion" SET "status"=\'APPROVED\',"approvedByPersonId"=\'foreign\',"approvedAt"=CURRENT_TIMESTAMP WHERE "id"=\'v1\'');
   await rejected('UPDATE "PersonConsentTemplateVersion" SET "status"=\'APPROVED\' WHERE "id"=\'v1\'');
   await approve("v1");
  });
  await t.test("exact wording and template scope cannot be rewritten or deleted",async()=>{
   for(const sql of ['UPDATE "PersonConsentTemplateVersion" SET "wordingJson"=\'{"changed":true}\' WHERE "id"=\'v1\'','UPDATE "PersonConsentTemplateVersion" SET "wordingHash"=$1 WHERE "id"=\'v1\'','DELETE FROM "PersonConsentTemplateVersion" WHERE "id"=\'v1\''])
    await rejected(sql,sql.includes("$1")?[otherHash]:[]);
   await rejected('UPDATE "PersonConsentTemplateVersion" SET "status"=\'DRAFT\',"approvedByPersonId"=NULL,"approvedAt"=NULL WHERE "id"=\'v1\'');
  });
  const rejectAction=async(action)=>{await db.query("SAVEPOINT action_rejection");try{await assert.rejects(action);}finally{await db.query("ROLLBACK TO SAVEPOINT action_rejection");await db.query("RELEASE SAVEPOINT action_rejection");}};
  await t.test("authority evidence requires approved wording and tenant-matching subject and actor",async()=>{
   await rejectAction(()=>authority("draft-proof","v2"));
   await rejectAction(()=>authority("foreign-actor","v1","a","child","foreign"));
   await rejectAction(()=>authority("foreign-child","v1","a","foreign"));
   await rejectAction(()=>authority("bad-hash","v1","a","child","actor",otherHash));
   await rejectAction(()=>authority("foreign-template","foreign-v"));
   await authority("proof");
  });
  await t.test("a child's decision cannot reuse another subject tenant template or wording",async()=>{
   for(const patch of [{person:"sibling"},{tenant:"b",person:"foreign"},{template:"v2"},{hash:otherHash},{evidence:"missing"}])
    await rejected(decisionSql,values("invalid",patch));
   await db.query(decisionSql,values("grant"));
  });
  await t.test("unknown purposes states invalid sequences and duplicate requests are blocked",async()=>{
   for(const patch of [{category:"UNKNOWN"},{decision:"PENDING"},{sequence:0},{sequence:-1},{sequence:1,request:"new-request"},{sequence:2,request:"grant"},{request:" "}])
    await rejected(decisionSql,values("invalid",patch));
   await db.query(decisionSql,values("independent",{category:"SPONSOR_ADVERTISING",sequence:1}));
  });
  await t.test("authority and decisions are append-only and protect parent history",async()=>{
   for(const table of ["PersonConsentAuthorityEvidence","PersonConsentDecision"]){
    await rejected('DELETE FROM "'+table+'"');
    await rejected('UPDATE "'+table+'" SET "createdAt"=CURRENT_TIMESTAMP');
   }
   await rejected('DELETE FROM "Person" WHERE "id"=\'child\'');
   await rejected('DELETE FROM "Tenant" WHERE "id"=\'a\'');
  });
  await t.test("retired wording blocks new grants but allows verified withdrawal",async()=>{
   await db.query('UPDATE "PersonConsentTemplateVersion" SET "status"=\'RETIRED\' WHERE "id"=\'v1\'');
   await rejected(decisionSql,values("late-grant",{sequence:2}));
   await rejectAction(()=>authority("late-proof"));
   await db.query(decisionSql,values("withdraw",{sequence:2,decision:"WITHDRAWN"}));
   await rejected('UPDATE "PersonConsentTemplateVersion" SET "status"=\'APPROVED\' WHERE "id"=\'v1\'');
   assert.equal((await db.query('SELECT "decision" FROM "PersonConsentDecision" WHERE "personId"=\'child\' AND "category"=\'WEBSITE_GROUP_PHOTOS\' ORDER BY "sequence" DESC LIMIT 1')).rows[0].decision,"WITHDRAWN");
  });
  const inviteSql='INSERT INTO "PersonConsentInvitationLink" ("id","tenantId","subjectPersonId","responderPersonId","issuedByPersonId","templateVersionId","wordingHash","tokenHash","createdAt","expiresAt","revokedAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP + $9::interval,$10)';
  const invite=(id,patch={})=>{const v={id,tenant:"a",subject:"child",responder:"actor",issuer:"actor",template:"v2",hash,tokenHash:otherHash,interval:"1 hour",revoked:null,...patch};return [v.id,v.tenant,v.subject,v.responder,v.issuer,v.template,v.hash,v.tokenHash,v.interval,v.revoked];};
  await t.test("invitation DDL binds approved wording people tenant token hash and bounded expiry",async()=>{
   await approve("v2");await template("v3");
   for(const patch of [{responder:"foreign"},{subject:"foreign"},{issuer:"foreign"},{template:"v3"},{hash:otherHash},{tokenHash:"raw-token"},{interval:"0 seconds"},{interval:"8 days"},{revoked:new Date()}])
    await rejected(inviteSql,invite("invalid-link",patch));
   await db.query(inviteSql,invite("link"));
   await rejected(inviteSql,invite("duplicate-hash"));
  });
  await t.test("invitation binding cannot be rewritten extended deleted or unrevoked",async()=>{
   for(const sql of ['UPDATE "PersonConsentInvitationLink" SET "subjectPersonId"=\'sibling\' WHERE "id"=\'link\'','UPDATE "PersonConsentInvitationLink" SET "expiresAt"="expiresAt"+INTERVAL \'1 hour\' WHERE "id"=\'link\'','DELETE FROM "PersonConsentInvitationLink" WHERE "id"=\'link\''])
    await rejected(sql);
   await db.query('UPDATE "PersonConsentInvitationLink" SET "revokedAt"=CURRENT_TIMESTAMP WHERE "id"=\'link\'');
   await rejected('UPDATE "PersonConsentInvitationLink" SET "revokedAt"=NULL WHERE "id"=\'link\'');
   await rejected('UPDATE "PersonConsentInvitationLink" SET "revokedAt"=CURRENT_TIMESTAMP WHERE "id"=\'link\'');
  });
  await t.test("verified proof validity requires a same-tenant reviewer and bounded non-null expiry",async()=>{
   const insert='INSERT INTO "PersonConsentAuthorityEvidence" ("id","tenantId","subjectPersonId","actorPersonId","templateVersionId","wordingHash","authorityPolicyId","verificationMethod","verificationReferenceHash","verifiedAt","verifiedByPersonId","validUntil") VALUES ($1,\'a\',\'child\',\'actor\',\'v2\',$2,\'policy\',\'synthetic\',$3,CURRENT_TIMESTAMP,$4,$5)';
   for(const [id,reviewer,expiry] of [["no-expiry","actor",null],["no-reviewer",null,new Date(Date.now()+600000)],["foreign-reviewer","foreign",new Date(Date.now()+600000)],["too-long","actor",new Date(Date.now()+3600000)]])
    await rejected(insert,[id,hash,otherHash,reviewer,expiry]);
   await db.query(insert,["reviewed-proof",hash,otherHash,"actor",new Date(Date.now()+300000)]);
  });
  await t.test("email challenge DDL protects immutable code binding attempts and one-use sessions",async()=>{
   await db.query(inviteSql,invite("email-invite",{tokenHash:"c".repeat(64)}));
   const insert='INSERT INTO "PersonConsentEmailChallenge" ("id","tenantId","invitationId","recipientHash","codeHash","secretVersion","createdAt","expiresAt") VALUES ($1,$2,$3,$4,$5,\'synthetic-v1\',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP+INTERVAL \'5 minutes\')';
   await rejected(insert,["foreign-email","b","email-invite",hash,otherHash]);
   await db.query(insert,["email","a","email-invite",hash,otherHash]);
   await rejected('UPDATE "PersonConsentEmailChallenge" SET "codeHash"=$1 WHERE "id"=\'email\'',[hash]);
   await rejected('UPDATE "PersonConsentEmailChallenge" SET "attempts"=1 WHERE "id"=\'email\'');
   await db.query('UPDATE "PersonConsentEmailChallenge" SET "deliveryState"=\'SENT\' WHERE "id"=\'email\'');
   await db.query('UPDATE "PersonConsentEmailChallenge" SET "attempts"=1 WHERE "id"=\'email\'');
   await rejected('UPDATE "PersonConsentEmailChallenge" SET "attempts"=0 WHERE "id"=\'email\'');
   await db.query('UPDATE "PersonConsentEmailChallenge" SET "attempts"=2,"verifiedAt"=CURRENT_TIMESTAMP,"sessionHash"=$1,"sessionExpiresAt"=CURRENT_TIMESTAMP+INTERVAL \'5 minutes\' WHERE "id"=\'email\'',[hash]);
   await rejected('UPDATE "PersonConsentEmailChallenge" SET "attempts"=3 WHERE "id"=\'email\'');
   await rejected('UPDATE "PersonConsentEmailChallenge" SET "verifiedAt"=NULL,"sessionHash"=NULL,"sessionExpiresAt"=NULL WHERE "id"=\'email\'');
   await db.query('UPDATE "PersonConsentEmailChallenge" SET "invalidatedAt"=CURRENT_TIMESTAMP WHERE "id"=\'email\'');
   await rejected('UPDATE "PersonConsentEmailChallenge" SET "invalidatedAt"=NULL WHERE "id"=\'email\'');
  });
  await t.test("authority policy declaration and review DDL keep scope identity intent and history",async()=>{
   await db.query('INSERT INTO "PersonConsentAuthorityPolicyVersion" ("id","tenantId","locale","wordingJson","wordingHash") VALUES (\'policy\',\'a\',\'de\',\'{}\',$1)',[hash]);
   await db.query('UPDATE "PersonConsentAuthorityPolicyVersion" SET "status"=\'APPROVED\',"approvedByPersonId"=\'actor\',"approvedAt"=CURRENT_TIMESTAMP WHERE "id"=\'policy\'');
   const declaration='INSERT INTO "PersonConsentAuthorityDeclaration" ("id","tenantId","invitationId","mailboxChallengeId","mailboxVerifiedAt","policyVersionId","policyWordingHash","responseJson","assessmentJson","fingerprint","outcome","reviewReasonsJson","requestKey","createdAt") VALUES ($1,$2,\'email-invite\',\'decl-challenge\',CURRENT_TIMESTAMP,\'policy\',$3,\'{}\',\'{}\',$4,\'REVIEW_REQUIRED\',\'["OBJECTION_REVIEW"]\',$5,CURRENT_TIMESTAMP)';
   await rejected(declaration,["early","a",hash,otherHash,"early"]);
   await db.query('INSERT INTO "PersonConsentEmailChallenge" ("id","tenantId","invitationId","recipientHash","codeHash","secretVersion","createdAt","expiresAt") VALUES (\'decl-challenge\',\'a\',\'email-invite\',$1,$2,\'synthetic-v1\',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP+INTERVAL \'5 minutes\')',[hash,otherHash]);
   await db.query('UPDATE "PersonConsentEmailChallenge" SET "deliveryState"=\'SENT\' WHERE "id"=\'decl-challenge\'');
   await db.query('UPDATE "PersonConsentEmailChallenge" SET "attempts"=1,"verifiedAt"=CURRENT_TIMESTAMP,"sessionHash"=$1,"sessionExpiresAt"=CURRENT_TIMESTAMP+INTERVAL \'5 minutes\' WHERE "id"=\'decl-challenge\'',['c'.repeat(64)]);
   await rejected(declaration,["foreign-declaration","b",hash,otherHash,"foreign"]);
   await db.query(declaration,["declaration","a",hash,otherHash,"one"]);
   await rejected(declaration,["duplicate","a",hash,otherHash,"one"]);
   await rejected('UPDATE "PersonConsentAuthorityDeclaration" SET "responseJson"=\'{"changed":true}\' WHERE "id"=\'declaration\'');
   const review='INSERT INTO "PersonConsentAuthorityReview" ("id","tenantId","declarationId","reviewerPersonId","sequence","decision","resolutionJson","reason","requestKey") VALUES ($1,\'a\',\'declaration\',$2,$3,\'APPROVED\',$4,\'Synthetic reviewed resolution\',$5)';
   await rejected(review,["unresolved","actor",1,JSON.stringify({authorityConfirmed:true,objectionResolved:false,subjectRightsSatisfied:true}),"unresolved"]);
   await rejected(review,["foreign-reviewer","foreign",1,JSON.stringify({authorityConfirmed:true,objectionResolved:true,subjectRightsSatisfied:true}),"foreign"]);
   await db.query(review,["review","actor",1,JSON.stringify({authorityConfirmed:true,objectionResolved:true,subjectRightsSatisfied:true}),"review"]);
   await rejected('UPDATE "PersonConsentAuthorityReview" SET "reason"=\'changed\' WHERE "id"=\'review\'');
   await rejected('UPDATE "PersonConsentAuthorityPolicyVersion" SET "wordingJson"=\'{"changed":true}\' WHERE "id"=\'policy\'');
  });
  await t.test("receipt history is immutable, tenant bound and encrypted audit expires separately",async()=>{
   const sql='INSERT INTO "PersonConsentReceipt" ("id","tenantId","personId","templateVersionId","wordingHash","authorityEvidenceId","requestKey","envelopeJson") VALUES ($1,$2,$3,$4,$5,$6,$7,$8)';
   await db.query(sql,["receipt","a","child","v1",hash,"proof","receipt-request","{}"]);
   await rejected(sql,["foreign-receipt","b","child","v1",hash,"proof","receipt-request","{}"]);
   await rejected(sql,["duplicate-receipt","a","child","v1",hash,"proof","receipt-request","{}"]);
   await rejected('UPDATE "PersonConsentReceipt" SET "envelopeJson"=\'{"changed":true}\' WHERE "id"=\'receipt\'');
   await rejected('DELETE FROM "PersonConsentReceipt" WHERE "id"=\'receipt\'');
   await db.query('INSERT INTO "PersonConsentReceiptAudit" ("receiptId","tenantId","subjectPersonId","ciphertextJson","retainUntil") VALUES (\'receipt\',\'a\',\'child\',\'{}\',CURRENT_TIMESTAMP+INTERVAL \'30 days\')');
   await rejected('DELETE FROM "PersonConsentReceiptAudit" WHERE "receiptId"=\'receipt\'');
  });
  await t.test("expired audit deletion remains scoped and preserves immutable receipts and decisions",async()=>{
   // UTC is the storage convention for Prisma's TIMESTAMP columns. Use already
   // expired fixtures to exercise the trigger without sleeping or changing history.
   await db.query("SET LOCAL TIME ZONE 'UTC'");
   await approve("foreign-v","foreign");
   await authority("audit-foreign-proof","foreign-v","b","foreign","foreign");
   await authority("audit-sibling-proof","v2","a","sibling","actor");
   const receiptSql='INSERT INTO "PersonConsentReceipt" ("id","tenantId","personId","templateVersionId","wordingHash","authorityEvidenceId","requestKey","envelopeJson") VALUES ($1,$2,$3,$4,$5,$6,$7,$8)';
   for(const [id,tenant,subject,version,proof] of [["audit-expired","a","child","v1","proof"],["audit-sibling","a","sibling","v2","audit-sibling-proof"],["audit-foreign","b","foreign","foreign-v","audit-foreign-proof"]]){
    await db.query(receiptSql,[id,tenant,subject,version,hash,proof,id,JSON.stringify({syntheticEnvelope:id})]);
   }
   const auditSql='INSERT INTO "PersonConsentReceiptAudit" ("receiptId","tenantId","subjectPersonId","ciphertextJson","createdAt","retainUntil") VALUES ($1,$2,$3,\'{"synthetic":true}\',CURRENT_TIMESTAMP-INTERVAL \'2 days\',CURRENT_TIMESTAMP-INTERVAL \'1 day\')';
   await rejected(auditSql,["audit-expired","b","foreign"]);
   await rejected(auditSql,["audit-sibling","a","child"]);
   for(const [id,tenant,subject] of [["audit-expired","a","child"],["audit-sibling","a","sibling"],["audit-foreign","b","foreign"]]){
    await db.query(auditSql,[id,tenant,subject]);
   }
   await rejected('UPDATE "PersonConsentReceiptAudit" SET "retainUntil"=CURRENT_TIMESTAMP+INTERVAL \'30 days\' WHERE "receiptId"=\'audit-expired\'');
   const receiptHistory=()=>db.query('SELECT * FROM "PersonConsentReceipt" ORDER BY "id"');
   const decisionHistory=()=>db.query('SELECT * FROM "PersonConsentDecision" ORDER BY "id"');
   const beforeReceipts=(await receiptHistory()).rows;
   const beforeDecisions=(await decisionHistory()).rows;
   const purgeSql='DELETE FROM "PersonConsentReceiptAudit" WHERE "tenantId"=$1 AND "subjectPersonId"=$2 AND "retainUntil"<=clock_timestamp() RETURNING "receiptId"';
   assert.deepEqual((await db.query(purgeSql,["a","child"])).rows,[{receiptId:"audit-expired"}]);
   assert.equal((await db.query(purgeSql,["a","child"])).rowCount,0);
   assert.deepEqual((await db.query('SELECT "receiptId" FROM "PersonConsentReceiptAudit" ORDER BY "receiptId"')).rows,[{receiptId:"audit-foreign"},{receiptId:"audit-sibling"},{receiptId:"receipt"}]);
   assert.deepEqual((await receiptHistory()).rows,beforeReceipts);
   assert.deepEqual((await decisionHistory()).rows,beforeDecisions);
   await rejected('DELETE FROM "PersonConsentReceipt" WHERE "id"=\'audit-expired\'');
   await rejected('DELETE FROM "PersonConsentReceiptAudit" WHERE "receiptId"=\'receipt\'');
  });
  await t.test("shared rate and synthetic inbox DDL enforce scope and bounds",async()=>{
   await db.query('INSERT INTO "PersonConsentRateBucket" VALUES ($1,$2,CURRENT_TIMESTAMP,1,CURRENT_TIMESTAMP+INTERVAL \'30 minutes\')',["a","c".repeat(64)]);
   await rejected('INSERT INTO "PersonConsentRateBucket" VALUES ($1,$2,CURRENT_TIMESTAMP,0,CURRENT_TIMESTAMP+INTERVAL \'30 minutes\')',["a","d".repeat(64)]);
   await rejected('INSERT INTO "PersonConsentSyntheticDelivery" VALUES (\'real-mail\',\'a\',\'{}\',CURRENT_TIMESTAMP+INTERVAL \'10 minutes\')');
  });
 }finally{await db.query("ROLLBACK");await db.end();}
});
