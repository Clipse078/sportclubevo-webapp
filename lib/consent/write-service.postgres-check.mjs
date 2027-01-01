import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import pg from "pg";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/consent/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {approveConsentTemplate:approve,recordConsentDecision:record,recordConsentSubmission:submit}=await import("./write-service.ts");
const {submitVerifiedConsentInvitation:submitLink}=await import("./invitation-submission.ts");
const {readVerifiedConsentFormView:readView}=await import("./read-form-view.ts");
const {recordConsentAuthorityDeclaration:recordAuthority,reviewConsentAuthorityDeclaration:reviewAuthority,approveConsentAuthorityPolicy:approveAuthority,hasUnresolvedConsentAuthorityReview:hasAuthorityHold}=await import("./declaration-service.ts");
const {authorityPolicyHash}=await import("./authority-policy.ts");
const {issueConsentEmailChallenge:issueEmail,verifyConsentEmailChallenge:verifyEmail,resolveConsentMailboxSession:mailboxSession}=await import("./email-challenges.ts");
const {issueVerifiedConsentAuthority:issueAuthority}=await import("./authority-issuance.ts");
const {issueConsentInvitation:issueLink,resolveVerifiedConsentInvitation:resolveLink,consentLinkTokenHash:tokenHash}=await import("./invitation-links.ts");
const {handleConfiguredConsentRoute}=await import("./public-runtime.ts");
const {openSyntheticConsentMail}=await import("./synthetic-inbox.ts");
const {consumeConsentRate}=await import("./shared-throttle.ts");
const {consentDeclarationVerifier}=await import("./declaration-access.ts");
const {consentReceiptStore}=await import("./receipt-store.ts");
const {verifyConsentReceipt}=await import("./receipt-core.ts");
const {generateKeyPairSync}=await import("node:crypto");
const {createConsentTemplateVersion}=await import("./template-version.ts");
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;
if(!raw)throw Error("Explicit disposable database required");
const target=new URL(raw);
if(!["127.0.0.1","localhost"].includes(target.hostname)||target.pathname!=="/clubcorner_test")throw Error("Local clubcorner_test only");
test("Prisma consent writes preserve replay concurrency rollback and evidence scope",async t=>{
 const pool=new pg.Pool({connectionString:raw}),db=new PrismaClient({adapter:new PrismaPg(pool)});
 const prefix="sce-consent-test-"+crypto.randomUUID(),tenantId=prefix,actor=prefix+"-actor",child=prefix+"-child",sibling=prefix+"-sibling",reviewer=prefix+"-reviewer";
 const wording={locale:"de",title:"Synthetic",introduction:"Synthetic",controller:"Synthetic",withdrawalInstructions:"Synthetic",privacyNotice:"Synthetic",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Synthetic test only"}))};
 const v1=createConsentTemplateVersion({tenantId,versionId:prefix+"-v1"},wording);
 const deps={db,authorize:async()=>({tenantId,actorPersonId:actor})};
 // Independent synthetic staff identity; the guardian and subject cannot approve their own declaration.
 const reviewDeps={db,authorize:async()=>({tenantId,actorPersonId:reviewer})};
 const command=(patch={})=>({tenantId,personId:child,templateVersionId:v1.versionId,wordingHash:v1.wordingHash,authorityEvidenceId:prefix+"-proof",category:CONSENT_CATEGORIES[0],decision:"GRANTED",requestKey:"first",...patch});
 try{
  await db.tenant.create({data:{id:tenantId,key:tenantId,name:"Synthetic consent CI"}});
  await db.person.createMany({data:[actor,child,sibling,reviewer].map(id=>({id,tenantId,firstName:"Synthetic",lastName:"Consent CI"}))});
  await db.personConsentTemplateVersion.create({data:{id:v1.versionId,tenantId,locale:wording.locale,wordingJson:v1.wording,wordingHash:v1.wordingHash}});
  await t.test("authenticated approval is idempotent for the bound actor",async()=>{
   const c={tenantId,templateVersionId:v1.versionId,wordingHash:v1.wordingHash};
   assert.equal((await approve(c,deps)).replayed,false);assert.equal((await approve(c,deps)).replayed,true);
   await assert.rejects(approve(c,{...deps,authorize:async()=>null}));
  });
  // Synthetic verified proof fixture only: this does not implement or bypass public verification.
  await db.personConsentAuthorityEvidence.create({data:{id:prefix+"-proof",tenantId,subjectPersonId:child,actorPersonId:actor,templateVersionId:v1.versionId,wordingHash:v1.wordingHash,authorityPolicyId:"synthetic-policy-v1",verificationMethod:"synthetic-ci",verificationReferenceHash:"b".repeat(64),verifiedAt:new Date(),validUntil:new Date(Date.now()+600000),verifiedByPersonId:actor}});
  await t.test("concurrent exact retries persist one decision",async()=>{
   const results=await Promise.all([record(command(),deps),record(command(),deps)]);
   assert.equal(results.filter(r=>r.replayed).length,1);assert.equal(results[0].decisionId,results[1].decisionId);
   assert.equal(await db.personConsentDecision.count({where:{tenantId}}),1);
  });
  await t.test("concurrent independent requests receive unique consecutive sequences",async()=>{
   const results=await Promise.all([record(command({requestKey:"second",decision:"DENIED"}),deps),record(command({requestKey:"third",decision:"WITHDRAWN"}),deps)]);
   assert.deepEqual(results.map(r=>r.sequence).sort(),[2,3]);
  });
  await t.test("changed replay borrowed actor and sibling subject cannot append",async()=>{
   const before=await db.personConsentDecision.count({where:{tenantId}});
   await assert.rejects(record(command({decision:"DENIED"}),deps),/Conflicting/);
   await assert.rejects(record(command({personId:sibling,requestKey:"sibling"}),deps),/authority/);
   await assert.rejects(record(command({requestKey:"borrowed"}),{...deps,authorize:async()=>({tenantId,actorPersonId:sibling})}),/authority/);
   assert.equal(await db.personConsentDecision.count({where:{tenantId}}),before);
  });
  await t.test("failure after an actual insert rolls back the transaction",async()=>{
   const before=await db.personConsentDecision.count({where:{tenantId}});
   const failing={...deps,db:{$transaction:(work,options)=>db.$transaction(async tx=>{await work(tx);throw Error("synthetic post-write failure");},options)}};
   await assert.rejects(record(command({requestKey:"rolled-back"}),failing),/synthetic/);
   assert.equal(await db.personConsentDecision.count({where:{tenantId}}),before);
   assert.equal(await db.personConsentDecision.count({where:{tenantId,requestKey:"rolled-back"}}),0);
  });
  await t.test("multi-purpose exact replay commits the whole set once and rejects a changed set",async()=>{
   const base={...command({requestKey:"multi"})};delete base.category;delete base.decision;
   const input={...base,selections:[{category:CONSENT_CATEGORIES[1],decision:"GRANTED"},{category:CONSENT_CATEGORIES[2],decision:"DENIED"}]};
   const results=await Promise.all([submit(input,deps),submit({...input,selections:[...input.selections].reverse()},deps)]);
   assert.equal(results.filter(r=>r.replayed).length,1);assert.equal(await db.personConsentDecision.count({where:{tenantId,requestKey:"multi"}}),2);
   await assert.rejects(submit({...input,selections:input.selections.slice(0,1)},deps),/Conflicting/);
   await assert.rejects(record(command({requestKey:"multi",category:CONSENT_CATEGORIES[1]}),deps),/Conflicting/);
  });
  await t.test("a failure after multiple real inserts rolls back the complete form submission",async()=>{
   const before=await db.personConsentDecision.count({where:{tenantId}});
   const base={...command({requestKey:"batch-rollback"})};delete base.category;delete base.decision;
   const input={...base,selections:[{category:CONSENT_CATEGORIES[3],decision:"GRANTED"},{category:CONSENT_CATEGORIES[4],decision:"DENIED"}]};
   const failing={...deps,db:{$transaction:(work,options)=>db.$transaction(async tx=>{await work(tx);throw Error("synthetic batch rollback");},options)}};
   await assert.rejects(submit(input,failing),/synthetic batch/);
   assert.equal(await db.personConsentDecision.count({where:{tenantId}}),before);
   assert.equal(await db.personConsentDecision.count({where:{tenantId,requestKey:"batch-rollback"}}),0);
  });
  await t.test("Prisma invitation stores a hash and needs independently verified subject-bound evidence",async()=>{
   const invitation=await issueLink({tenantId,subjectPersonId:child,responderPersonId:actor,templateVersionId:v1.versionId,wordingHash:v1.wordingHash,lifetimeSeconds:3600},{...deps,now:()=>new Date()});
   const saved=await db.personConsentInvitationLink.findUniqueOrThrow({where:{id:invitation.invitationId}});
   assert.equal(saved.tokenHash,tokenHash(invitation.token));assert.equal(JSON.stringify(saved).includes(invitation.token),false);
   const linkDeps={db,now:()=>new Date()};
   assert.equal(await resolveLink(tenantId,invitation.token,linkDeps),null);
   const verified={...linkDeps,verifyAuthority:async binding=>({invitationId:binding.invitationId,authorityEvidenceId:prefix+"-proof",validUntil:new Date(Date.now()+300000)})};
   const access=await resolveLink(tenantId,invitation.token,verified);assert.equal(access.subjectPersonId,child);assert.equal(access.responderPersonId,actor);
   assert.equal(await resolveLink("other-tenant",invitation.token,verified),null);
   const siblingLink=await issueLink({tenantId,subjectPersonId:sibling,responderPersonId:actor,templateVersionId:v1.versionId,wordingHash:v1.wordingHash,lifetimeSeconds:3600},{...deps,now:()=>new Date()});
   assert.equal(await resolveLink(tenantId,siblingLink.token,verified),null);
   await db.personConsentInvitationLink.update({where:{id:invitation.invitationId},data:{revokedAt:new Date()}});
   assert.equal(await resolveLink(tenantId,invitation.token,verified),null);
  });
  const createSubmissionLink=()=>issueLink({tenantId,subjectPersonId:child,responderPersonId:actor,templateVersionId:v1.versionId,wordingHash:v1.wordingHash,lifetimeSeconds:3600},{...deps,now:()=>new Date()});
  const verifiedLinkDeps=()=>({db,now:()=>new Date(),verifyAuthority:async binding=>({invitationId:binding.invitationId,authorityEvidenceId:prefix+"-proof",validUntil:new Date(Date.now()+300000)})});
  await t.test("verified invitation submission derives scope from the link and atomically replays the full form",async()=>{
   const invitation=await createSubmissionLink(),access=verifiedLinkDeps();
   const answers={requestKey:"public-form",selections:[{category:CONSENT_CATEGORIES[5],decision:"GRANTED"},{category:CONSENT_CATEGORIES[6],decision:"DENIED"}],personId:sibling,actorPersonId:sibling,tenantId:"injected-tenant"};
   const saved=await submitLink(tenantId,invitation.token,answers,access);
   assert.equal(saved.decisions.length,2);assert.equal(saved.replayed,false);
   const retry=await submitLink(tenantId,invitation.token,answers,access);assert.equal(retry.replayed,true);
   const rows=await db.personConsentDecision.findMany({where:{tenantId,requestKey:"public-form"}});
   assert.equal(rows.length,2);assert.ok(rows.every(row=>row.personId===child&&row.authorityEvidenceId===prefix+"-proof"));
   await db.personConsentInvitationLink.update({where:{id:invitation.invitationId},data:{revokedAt:new Date()}});
   await assert.rejects(submitLink(tenantId,invitation.token,answers,access));
  });
  await t.test("revocation between verification and transaction prevents every insert",async()=>{
   const invitation=await createSubmissionLink(),access=verifiedLinkDeps();
   const guarded={...access,db:new Proxy(db,{get(target,key){if(key==="$transaction")return async(work,options)=>{
    await db.personConsentInvitationLink.update({where:{id:invitation.invitationId},data:{revokedAt:new Date()}});
    return db.$transaction(work,options);
   };return Reflect.get(target,key,target);}})};
   const before=await db.personConsentDecision.count({where:{tenantId}});
   await assert.rejects(submitLink(tenantId,invitation.token,{requestKey:"revoked-before-write",selections:[{category:CONSENT_CATEGORIES[7],decision:"GRANTED"}]},guarded));
   assert.equal(await db.personConsentDecision.count({where:{tenantId}}),before);
  });
  await t.test("verification expiry after multiple actual inserts rolls back the whole linked submission",async()=>{
   const invitation=await createSubmissionLink();let current=new Date();
   const access={...verifiedLinkDeps(),now:()=>current};
   const delayed={...access,db:new Proxy(db,{get(target,key){if(key==="$transaction")return (work,options)=>db.$transaction(tx=>{
    let inserts=0;
    const proxy=new Proxy(tx,{get(inner,property){
     if(property==="personConsentDecision")return new Proxy(tx.personConsentDecision,{get(model,method){
      if(method==="create")return async args=>{const row=await tx.personConsentDecision.create(args);if(++inserts===2)current=new Date(Date.now()+600000);return row;};
      return Reflect.get(model,method,model);
     }});
     return Reflect.get(inner,property,inner);
    }});
    return work(proxy);
   },options);return Reflect.get(target,key,target);}})};
   const before=await db.personConsentDecision.count({where:{tenantId}});
   await assert.rejects(submitLink(tenantId,invitation.token,{requestKey:"expired-after-write",selections:[{category:CONSENT_CATEGORIES[7],decision:"GRANTED"},{category:CONSENT_CATEGORIES[8],decision:"DENIED"}]},delayed),/expired/);
   assert.equal(await db.personConsentDecision.count({where:{tenantId}}),before);
   assert.equal(await db.personConsentDecision.count({where:{tenantId,requestKey:"expired-after-write"}}),0);
  });
  await t.test("authority issuer persists an immutable reviewed proof and replays exact verifier results",async()=>{
   const invitation=await createSubmissionLink(),verifiedAt=new Date(),validUntil=new Date(verifiedAt.getTime()+300000);
   const issuance={...deps,now:()=>new Date(),verifyAuthority:async binding=>({...binding,authorityPolicyId:"synthetic-reviewed-policy-v1",verificationMethod:"synthetic-ci-review",verificationReferenceHash:"c".repeat(64),verifiedAt,validUntil})};
   const concurrent=await Promise.all([issueAuthority({tenantId,invitationId:invitation.invitationId},issuance),issueAuthority({tenantId,invitationId:invitation.invitationId},issuance)]);
   assert.equal(concurrent.filter(result=>!result.replayed).length,1);
   const first=concurrent.find(result=>!result.replayed);
   const retry=await issueAuthority({tenantId,invitationId:invitation.invitationId},issuance);
   assert.equal(first.replayed,false);assert.equal(retry.replayed,true);assert.equal(first.authorityEvidenceId,retry.authorityEvidenceId);
   const proof=await db.personConsentAuthorityEvidence.findUniqueOrThrow({where:{id:first.authorityEvidenceId}});
   assert.equal(proof.verifiedByPersonId,actor);assert.equal(proof.validUntil.getTime(),validUntil.getTime());
   const access=await resolveLink(tenantId,invitation.token,{db,now:()=>new Date(),verifyAuthority:async()=>first});
   assert.equal(access.authorityEvidenceId,first.authorityEvidenceId);
   await db.person.update({where:{id:child},data:{email:"private@example.invalid",notes:"PRIVATE-SYNTHETIC-NOTES",dateOfBirth:new Date("2015-01-01")}});
   const form=await readView(tenantId,invitation.token,{db,now:()=>new Date(),verifyAuthority:async()=>first});
   assert.equal(form.subject.name,"Synthetic Consent CI");assert.equal(form.responder.name,"Synthetic Consent CI");
   assert.equal(form.wording.title,"Synthetic");assert.equal(form.wordingHash,v1.wordingHash);assert.match(form.sessionKey,/^[a-f0-9]{64}$/);
   const json=JSON.stringify(form);for(const hidden of ["private@example.invalid","PRIVATE-SYNTHETIC-NOTES","dateOfBirth","authorityEvidenceId","verificationReferenceHash","tenantId","subjectPersonId"])assert.equal(json.includes(hidden),false);
   assert.equal(await readView(tenantId,invitation.token,{db,now:()=>new Date()}),null);
   const expiredId=prefix+"-expired-proof";
   await db.personConsentAuthorityEvidence.create({data:{id:expiredId,tenantId,subjectPersonId:child,actorPersonId:actor,templateVersionId:v1.versionId,wordingHash:v1.wordingHash,authorityPolicyId:"synthetic-policy",verificationMethod:"synthetic-ci",verificationReferenceHash:"d".repeat(64),verifiedAt:new Date(Date.now()-600000),validUntil:new Date(Date.now()-300000),verifiedByPersonId:actor}});
   assert.equal(await resolveLink(tenantId,invitation.token,{db,now:()=>new Date(),verifyAuthority:async()=>({...first,authorityEvidenceId:expiredId})}),null);
  });
  await t.test("email challenge attempts commit one-use verification and resend revokes mailbox sessions",async()=>{
   await db.person.update({where:{id:actor},data:{email:"guardian@example.invalid"}});
   const invitation=await createSubmissionLink();let clock=new Date();const delivered=[];
   const mail={db,now:()=>new Date(clock),deliveryEnabled:true,activeSecretVersion:"synthetic-v1",secret:version=>version==="synthetic-v1"?Buffer.alloc(32,7):undefined,throttle:async()=>true,deliver:async input=>{delivered.push(input);}};
   const before=await db.personConsentDecision.count({where:{tenantId}});
   const challenge=await issueEmail(tenantId,invitation.token,mail),correct=delivered[0].code,wrong=correct==="000000"?"000001":"000000";
   for(let n=1;n<=5;n++){assert.equal(await verifyEmail(tenantId,invitation.token,challenge.challengeId,wrong,mail),null);assert.equal((await db.personConsentEmailChallenge.findUniqueOrThrow({where:{id:challenge.challengeId}})).attempts,n);}
   assert.equal(await verifyEmail(tenantId,invitation.token,challenge.challengeId,correct,mail),null);
   clock=new Date(clock.getTime()+61000);
   const next=await issueEmail(tenantId,invitation.token,mail);
   const results=await Promise.all([verifyEmail(tenantId,invitation.token,next.challengeId,delivered[1].code,mail),verifyEmail(tenantId,invitation.token,next.challengeId,delivered[1].code,mail)]);
   assert.equal(results.filter(Boolean).length,1);
   const verified=results.find(Boolean);assert.ok(await mailboxSession(tenantId,invitation.token,verified.sessionToken,mail));
   const saved=await db.personConsentEmailChallenge.findUniqueOrThrow({where:{id:next.challengeId}});
   assert.notEqual(saved.sessionHash,verified.sessionToken);assert.notEqual(saved.codeHash,delivered[1].code);
   clock=new Date(clock.getTime()+61000);await issueEmail(tenantId,invitation.token,mail);
   assert.equal(await mailboxSession(tenantId,invitation.token,verified.sessionToken,mail),null);
   assert.equal(await db.personConsentDecision.count({where:{tenantId}}),before);
  });
  await t.test("fresh OTP handoff rejects changed recipient, revoked link and invalidated code after commit",async()=>{
   const decisionsBefore=await db.personConsentDecision.count({where:{tenantId}}),authorityBefore=await db.personConsentAuthorityEvidence.count({where:{tenantId}});
   for(const mode of ["changed-recipient","revoked","invalidated"]){
    const invitation=await createSubmissionLink(),delivered=[];let transactions=0;
    const mail={db:{$transaction:async(work,options)=>{
     const result=await db.$transaction(work,options);
     if(++transactions===1){
      if(mode==="changed-recipient")await db.person.update({where:{id:actor},data:{email:"changed@example.invalid"}});
      if(mode==="revoked")await db.personConsentInvitationLink.update({where:{id:invitation.invitationId},data:{revokedAt:new Date()}});
      if(mode==="invalidated")await db.personConsentEmailChallenge.updateMany({where:{tenantId,invitationId:invitation.invitationId},data:{invalidatedAt:new Date()}});
     }
     return result;
    }},now:()=>new Date(),deliveryEnabled:true,activeSecretVersion:"synthetic-v1",secret:version=>version==="synthetic-v1"?Buffer.alloc(32,7):undefined,throttle:async()=>true,deliver:async input=>{delivered.push(input);}};
    try{
     await assert.rejects(issueEmail(tenantId,invitation.token,mail),/Consent email unavailable/,mode);
     assert.equal(delivered.length,0,mode);
     const rows=await db.personConsentEmailChallenge.findMany({where:{tenantId,invitationId:invitation.invitationId}});
     assert.equal(rows.length,1);assert.ok(rows[0].deliveryState==="FAILED"||rows[0].invalidatedAt,mode);
     assert.equal(rows[0].verifiedAt,null);
     assert.equal(await db.personConsentDecision.count({where:{tenantId}}),decisionsBefore);
     assert.equal(await db.personConsentAuthorityEvidence.count({where:{tenantId}}),authorityBefore);
    }finally{await db.person.update({where:{id:actor},data:{email:"guardian@example.invalid"}});}
   }
  });
  await t.test("email-verified declarations replay exactly and objections require explicit review resolution",async()=>{
   const decisionCountBefore=await db.personConsentDecision.count({where:{tenantId}});
   const authorityCountBefore=await db.personConsentAuthorityEvidence.count({where:{tenantId}});
   const policyId=prefix+"-authority-policy",policyWording={locale:"de",title:"Synthetic authority",emailNotice:"Synthetic identity notice",selfDeclaration:"Synthetic self authority",guardianDeclaration:"Synthetic guardian authority",intentDeclaration:"Synthetic signing intent",reviewNotice:"Synthetic review notice",allowSelfDeclarations:true,allowGuardianDeclarations:true};
   const policyHash=authorityPolicyHash(policyWording);
   await db.personConsentAuthorityPolicyVersion.create({data:{id:policyId,tenantId,locale:"de",wordingJson:policyWording,wordingHash:policyHash}});
   await approveAuthority({tenantId,policyVersionId:policyId,wordingHash:policyHash},{...deps,now:()=>new Date()});
   const invitation=await createSubmissionLink(),sent=[];
   const mail={db,now:()=>new Date(),deliveryEnabled:true,activeSecretVersion:"synthetic-v1",secret:version=>version==="synthetic-v1"?Buffer.alloc(32,7):undefined,throttle:async()=>true,deliver:async item=>{sent.push(item);}};
   const challenge=await issueEmail(tenantId,invitation.token,mail);
   const session=await verifyEmail(tenantId,invitation.token,challenge.challengeId,sent[0].code,mail);
   const commands={tenantId,invitationToken:invitation.token,mailboxSessionToken:session.sessionToken,policyVersionId:policyId,policyWordingHash:policyHash,requestKey:"authority-one",answer:{signedName:"Synthetic Consent CI",basis:"GUARDIAN",authorityConfirmed:true,intentConfirmed:true,knownObjection:"NO"}};
   const declarationDeps={mail,assess:async()=>({subjectRights:"SATISFIED",expectedResponder:true})};
   const concurrent=await Promise.all([recordAuthority(commands,declarationDeps),recordAuthority(commands,declarationDeps)]);
   assert.equal(concurrent.filter(result=>!result.replayed).length,1);assert.ok(concurrent.every(result=>result.outcome==="ACCEPTED"));
   await assert.rejects(recordAuthority({...commands,answer:{...commands.answer,knownObjection:"YES"}},declarationDeps),/Conflicting/);
   const disputed=await recordAuthority({...commands,requestKey:"authority-objection",answer:{...commands.answer,knownObjection:"YES"}},declarationDeps);assert.equal(disputed.outcome,"REVIEW_REQUIRED");
   const waiting=await recordAuthority({...commands,requestKey:"authority-waiting"},declarationDeps);assert.equal(waiting.outcome,"WAITING_REVIEW");
   const review={tenantId,declarationId:disputed.declarationId,decision:"APPROVED",reason:"Synthetic independently resolved all authority and objection checks",requestKey:"review-one",resolution:{authorityConfirmed:true,objectionResolved:false,subjectRightsSatisfied:true}};
   await assert.rejects(reviewAuthority(review,deps),/Independent authority reviewer required/);
   await assert.rejects(reviewAuthority(review,{...reviewDeps,authorize:async()=>({tenantId,actorPersonId:child})}),/Independent authority reviewer required/);
   await assert.rejects(reviewAuthority(review,reviewDeps),/explicit resolution/);
   const approved=await reviewAuthority({...review,resolution:{...review.resolution,objectionResolved:true}},reviewDeps);assert.equal(approved.sequence,1);
   assert.equal((await reviewAuthority({...review,resolution:{...review.resolution,objectionResolved:true}},reviewDeps)).replayed,true);
   assert.equal(await db.$transaction(tx=>hasAuthorityHold(tx,tenantId,child)),false);
   const renewed=await recordAuthority({...commands,requestKey:"authority-after-review"},declarationDeps);assert.equal(renewed.outcome,"ACCEPTED");
   assert.equal(await db.personConsentAuthorityDeclaration.count({where:{tenantId}}),4);
   assert.equal(await db.personConsentDecision.count({where:{tenantId}}),decisionCountBefore);
   assert.equal(await db.personConsentAuthorityEvidence.count({where:{tenantId}}),authorityCountBefore);
   const verifier=consentDeclarationVerifier(invitation.token,session.sessionToken,{mail,policyVersionId:policyId,policyWordingHash:policyHash});
   const approvedAccess=await resolveLink(tenantId,invitation.token,{db,now:mail.now,verifyAuthority:verifier});assert.ok(approvedAccess);
   const proof=await db.personConsentAuthorityEvidence.findUniqueOrThrow({where:{id:approvedAccess.authorityEvidenceId}});
   assert.equal(proof.verifiedByPersonId,null);assert.equal(proof.declarationId,renewed.declarationId);
   const pair=generateKeyPairSync("ed25519"),keys={keyId:"synthetic-ci",privateKey:pair.privateKey,publicKeys:{"synthetic-ci":pair.publicKey}};
   const answers={requestKey:"receipt-roundtrip",selections:CONSENT_CATEGORIES.map(category=>({category,decision:"DENIED"}))};
   const linked={db,now:mail.now,verifyAuthority:verifier,storeReceipt:consentReceiptStore(keys,{enabled:true,retentionDays:30,keyId:"synthetic-audit",key:Buffer.alloc(32,11),ip:"192.0.2.1",source:"TRUSTED_EDGE"})};
   await assert.rejects(submitLink(tenantId,invitation.token,{...answers,requestKey:"receipt-failed"},{...linked,storeReceipt:async()=>{throw Error("synthetic seal failure");}}),/synthetic seal failure/);
   assert.equal(await db.personConsentDecision.count({where:{tenantId,requestKey:"receipt-failed"}}),0);
   const saved=await submitLink(tenantId,invitation.token,answers,linked),replay=await submitLink(tenantId,invitation.token,answers,linked);
   assert.equal(replay.receiptId,saved.receiptId);assert.equal(replay.replayed,true);
   assert.equal(await db.personConsentReceipt.count({where:{tenantId}}),1);
   const receipt=await db.personConsentReceipt.findUniqueOrThrow({where:{id:saved.receiptId}});
   assert.equal(verifyConsentReceipt(receipt.envelopeJson,{keyId:keys.keyId,publicKey:pair.publicKey},tenantId),true);
   assert.equal(receipt.envelopeJson.payload.verifiedEmail,"guardian@example.invalid");
   const metadata=await db.personConsentReceiptAudit.findUniqueOrThrow({where:{receiptId:saved.receiptId}});
   assert.equal(JSON.stringify(metadata.ciphertextJson).includes("192.0.2.1"),false);
   assert.equal(await db.personConsentReceipt.findFirst({where:{id:saved.receiptId,tenantId:"another-tenant"}}),null);

  });
  await t.test("configured public route completes mailbox declaration choices receipt and private test delivery",async()=>{
   const {readFile}=await import("node:fs/promises");
   const {clubImageSelections}=await import("./club-images.ts");
   const fixture=JSON.parse(await readFile(new URL("./fixtures/deployed-synthetic-receipt-20261216.json",import.meta.url),"utf8")).payload;
   const media=createConsentTemplateVersion({tenantId,versionId:prefix+"-media"},fixture.template.wording);
   const scope={tenantId,templateVersionId:media.versionId,wordingHash:media.wordingHash};
   await db.personConsentTemplateVersion.create({data:{id:media.versionId,tenantId,locale:"de",wordingJson:media.wording,wordingHash:media.wordingHash}});
   await approve(scope,deps);
   const policyId=prefix+"-route-policy",policyWording=fixture.authority.wording,policyHash=authorityPolicyHash(policyWording);
   await db.personConsentAuthorityPolicyVersion.create({data:{id:policyId,tenantId,locale:"de",wordingHash:policyHash,wordingJson:policyWording}});
   await approveAuthority({tenantId,policyVersionId:policyId,wordingHash:policyHash},{...deps,now:()=>new Date()});
   const invitation=await issueLink({...scope,subjectPersonId:child,responderPersonId:actor,lifetimeSeconds:3600},{...deps,now:()=>new Date()}),pair=generateKeyPairSync("ed25519"),origin="https://consent-acceptance.example",inboxKey=Buffer.alloc(32,23);
   const env={NODE_ENV:"production",VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"feature/clubcorner-consent",SCE_CONSENT_SYNTHETIC_ENABLED:"true",SCE_CONSENT_DATABASE_URL:"postgresql://synthetic:synthetic@ep-isolated.neon.tech/sce_consent_acceptance_ci",
    SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify({tenantId,origin,databaseHost:"ep-isolated.neon.tech",databaseName:"sce_consent_acceptance_ci",policyVersionId:policyId,policyWordingHash:policyHash,keyId:"route-key"}),
    SCE_CONSENT_CODE_SECRET:Buffer.alloc(32,21).toString("base64"),SCE_CONSENT_SYNTHETIC_INBOX_KEY:inboxKey.toString("base64"),SCE_CONSENT_SIGNING_PRIVATE_KEY:pair.privateKey.export({type:"pkcs8",format:"pem"}),SCE_CONSENT_VERIFICATION_KEYS:JSON.stringify({"route-key":pair.publicKey.export({type:"spki",format:"pem"})})};
   let cookie="";
   const call=async(action,fields={},database=db)=>handleConfiguredConsentRoute(new Request(origin+"/api/public/consent/"+tenantId,{method:"POST",headers:{origin,"content-type":"application/json",...(cookie?{cookie}:{})},body:JSON.stringify({action,token:invitation.token,...fields})}),tenantId,env,async()=>database);
   assert.equal((await (await call("state")).json()).state.stage,"EMAIL_REQUIRED");
   assert.equal((await call("send-code")).status,200);
   const privateMessage=await db.personConsentSyntheticDelivery.findFirstOrThrow({where:{tenantId},orderBy:{expiresAt:"desc"}});
   const message=openSyntheticConsentMail(privateMessage,inboxKey,new Date());assert.equal(message.recipient,"guardian@example.invalid");
   const verified=await call("verify-code",{code:message.code});assert.equal(verified.status,200);cookie=verified.headers.get("set-cookie").split(";")[0];
   assert.deepEqual(await verified.json(),{ok:true});
   const declarationState=await (await call("state")).json();assert.equal(declarationState.state.stage,"DECLARATION");
   assert.equal(JSON.stringify(declarationState).includes(message.recipient),false);
   const declaration=await call("declare",{requestKey:"public-route-declaration",answer:{signedName:"Synthetic Consent CI",basis:"GUARDIAN",authorityConfirmed:true,intentConfirmed:true,knownObjection:"NO",privacyNoticeAcknowledged:true}});
   assert.equal((await declaration.json()).outcome,"ACCEPTED");
   const view=await (await call("state")).json();assert.equal(view.state.stage,"CHOICES");
   const rejectStaleMailbox=async(answers)=>{
    const beforeDecisions=await db.personConsentDecision.count({where:{tenantId}}),beforeReceipts=await db.personConsentReceipt.count({where:{tenantId}});
    let changed=false;
    const guarded=new Proxy(db,{get(target,key){
     if(key==="$transaction")return async(work,options)=>{
      // Only the atomic decision/receipt write uses this explicit timeout; earlier
      // mailbox/authority verification has already committed when we change the address.
      if(options?.timeout===15000&&!changed){
       await db.person.update({where:{id:actor},data:{email:"changed@example.invalid"}});
       changed=true;
      }
      return db.$transaction(work,options);
     };
     return Reflect.get(target,key,target);
    }});
    try{
     const response=await call("submit",answers,guarded);
     assert.ok(changed,"synthetic address change occurred after verification");
     assert.equal(response.status,403);assert.deepEqual(await response.json(),{ok:false,reason:"unavailable"});
     assert.equal(await db.personConsentDecision.count({where:{tenantId}}),beforeDecisions);
     assert.equal(await db.personConsentReceipt.count({where:{tenantId}}),beforeReceipts);
    }finally{await db.person.update({where:{id:actor},data:{email:"guardian@example.invalid"}});}
   };
   await rejectStaleMailbox({requestKey:"public-route-stale-mailbox",selections:clubImageSelections("DENIED")});
   const rejectSupersededDeclaration=async(answers)=>{
    const beforeDecisions=await db.personConsentDecision.count({where:{tenantId}}),beforeReceipts=await db.personConsentReceipt.count({where:{tenantId}});
    const key="public-route-revoke-intent-"+answers.requestKey;
    let changed=false;
    const guarded=new Proxy(db,{get(target,property){
     if(property==="$transaction")return async(work,options)=>{
      if(options?.timeout===15000&&!changed){
       const response=await call("declare",{requestKey:key,answer:{signedName:"Synthetic Consent CI",basis:"GUARDIAN",authorityConfirmed:true,intentConfirmed:false,knownObjection:"NO",privacyNoticeAcknowledged:true}});
       assert.equal(response.status,200);assert.equal((await response.json()).outcome,"DECLINED");
       changed=true;
      }
      return db.$transaction(work,options);
     };
     return Reflect.get(target,property,target);
    }});
    try{
     const response=await call("submit",answers,guarded);
     assert.ok(changed,"synthetic newer declaration occurred after authority verification");
     assert.equal(response.status,403);assert.deepEqual(await response.json(),{ok:false,reason:"unavailable"});
     assert.equal(await db.personConsentDecision.count({where:{tenantId}}),beforeDecisions);
     assert.equal(await db.personConsentReceipt.count({where:{tenantId}}),beforeReceipts);
    }finally{await db.personConsentAuthorityDeclaration.deleteMany({where:{tenantId,requestKey:key}});}
   };
   await rejectSupersededDeclaration({requestKey:"public-route-stale-declaration",selections:clubImageSelections("DENIED")});
   const observed=[];
   for(const decision of ["DENIED","GRANTED","WITHDRAWN"]){
    if(decision==="WITHDRAWN"){
     await db.personConsentTemplateVersion.update({where:{id:media.versionId},data:{status:"RETIRED"}});
     const retired=await (await call("state")).json();
     assert.equal(retired.state.view.withdrawalOnly,true);
    }
    const answer={requestKey:"public-route-"+decision,selections:clubImageSelections(decision)};
    const response=await call("submit",answer);
    assert.equal(response.status,200);
    const {receipt}=await response.json();
    assert.equal(verifyConsentReceipt(receipt,{keyId:"route-key",publicKey:pair.publicKey},tenantId),true);
    assert.equal(receipt.payload.authority.answer.privacyNoticeAcknowledged,true);
    assert.deepEqual((await (await call("submit",answer)).json()).receipt,receipt);
    observed.push(receipt.payload.receiptId);
    const rows=await db.personConsentDecision.findMany({where:{tenantId,personId:child,templateVersionId:media.versionId,requestKey:answer.requestKey},select:{category:true,decision:true}});
    const ordered=choices=>choices.map(c=>c.category+"="+c.decision).sort();
    assert.deepEqual(ordered(rows),ordered(answer.selections));
    assert.deepEqual(ordered(receipt.payload.choices),ordered(rows));
    const saved=await db.personConsentReceipt.findFirstOrThrow({where:{tenantId,id:receipt.payload.receiptId}});
    assert.deepEqual(saved.envelopeJson,receipt);
    if(decision==="DENIED"){
     await rejectStaleMailbox(answer);
     await rejectSupersededDeclaration(answer);
     assert.deepEqual((await db.personConsentReceipt.findFirstOrThrow({where:{tenantId,id:receipt.payload.receiptId}})).envelopeJson,receipt);
     const forged=await call("submit",{...answer,subjectPersonId:sibling});assert.equal(forged.status,400);
    }
   }
   assert.equal(new Set(observed).size,3);
   assert.equal(await db.personConsentDecision.count({where:{tenantId,templateVersionId:media.versionId}}),24);
   const burst=await Promise.all(Array.from({length:10},()=>consumeConsentRate(db,tenantId,Buffer.alloc(32,21),"ISSUE","c".repeat(64),3)));
   assert.equal(burst.filter(Boolean).length,3);
  });
  await t.test("live authority assessment reuses only reviewed verified mailbox evidence",async()=>{
   const {assessLiveConsentAuthority}=await import("./live-authority-assessment.ts");
   const policyId=prefix+"-authority-policy";
   const policy=await db.personConsentAuthorityPolicyVersion.findFirstOrThrow({where:{tenantId,id:policyId},select:{wordingHash:true}});
   const invitation=await issueLink({tenantId,subjectPersonId:sibling,responderPersonId:actor,templateVersionId:v1.versionId,wordingHash:v1.wordingHash,lifetimeSeconds:3600},{...deps,now:()=>new Date()});
   const sent=[];let clock=new Date();
   const mail={db,now:()=>new Date(clock),deliveryEnabled:true,activeSecretVersion:"synthetic-v1",secret:version=>version==="synthetic-v1"?Buffer.alloc(32,7):undefined,throttle:async()=>true,deliver:async input=>{sent.push(input);}};
   const declare=async(requestKey)=>{
    const challenge=await issueEmail(tenantId,invitation.token,mail);
    const verified=await verifyEmail(tenantId,invitation.token,challenge.challengeId,sent.at(-1).code,mail);
    assert.ok(verified);
    return recordAuthority({tenantId,invitationToken:invitation.token,mailboxSessionToken:verified.sessionToken,policyVersionId:policyId,policyWordingHash:policy.wordingHash,requestKey,answer:{signedName:"Synthetic Consent CI",basis:"GUARDIAN",authorityConfirmed:true,intentConfirmed:true,knownObjection:"NO"}},{mail,assess:assessLiveConsentAuthority});
   };
   const decisionsBefore=await db.personConsentDecision.count({where:{tenantId}}),proofsBefore=await db.personConsentAuthorityEvidence.count({where:{tenantId}});
   try{
    const first=await declare("mailbox-review-first");assert.equal(first.outcome,"REVIEW_REQUIRED");
    await reviewAuthority({tenantId,declarationId:first.declarationId,decision:"APPROVED",reason:"Synthetic exact mailbox authority review",requestKey:"mailbox-review",resolution:{authorityConfirmed:true,objectionResolved:true,subjectRightsSatisfied:true}},reviewDeps);
    clock=new Date(+clock+61000);
    const same=await declare("mailbox-review-same");assert.equal(same.outcome,"ACCEPTED");
    const earlier=await db.personConsentAuthorityDeclaration.findFirstOrThrow({where:{tenantId,id:first.declarationId},select:{mailboxChallengeId:true}});
    assert.ok((await db.personConsentEmailChallenge.findUniqueOrThrow({where:{id:earlier.mailboxChallengeId}})).invalidatedAt);
    await db.person.update({where:{id:actor},data:{email:"different@example.invalid"}});
    clock=new Date(+clock+61000);
    const changed=await declare("mailbox-review-changed");assert.equal(changed.outcome,"REVIEW_REQUIRED");
    assert.equal(await db.personConsentDecision.count({where:{tenantId}}),decisionsBefore);
    assert.equal(await db.personConsentAuthorityEvidence.count({where:{tenantId}}),proofsBefore);
   }finally{await db.person.update({where:{id:actor},data:{email:"guardian@example.invalid"}});}
  });
  await t.test("submission survives a hosted-latency transaction longer than Prisma's default five seconds",async()=>{
   let delayed=false;
   const result=await submit({...command(),requestKey:"hosted-latency",selections:[{category:"SPONSOR_ADVERTISING",decision:"DENIED"}]},{
    ...deps,validateSubmissionAccess:async tx=>{if(!delayed){delayed=true;await tx.$queryRaw`SELECT 1 AS waited FROM pg_sleep(6)`;}}
   });
   assert.equal(result.replayed,false);
   assert.equal(await db.personConsentDecision.count({where:{tenantId,requestKey:"hosted-latency"}}),1);
  });
  await t.test("other-representative objection query respects latest actor, subject, purpose and wording",async()=>{
   const {hasOtherRepresentativeConsentObjection:conflict}=await import("./decision-conflict.ts");
   const category="NAME_PUBLICATION",proofId=prefix+"-other-representative-proof";
   await db.personConsentAuthorityEvidence.create({data:{id:proofId,tenantId,subjectPersonId:child,actorPersonId:sibling,templateVersionId:v1.versionId,wordingHash:v1.wordingHash,authorityPolicyId:"synthetic-policy-v1",verificationMethod:"synthetic-ci",verificationReferenceHash:"c".repeat(64),verifiedAt:new Date(),validUntil:new Date(Date.now()+600000),verifiedByPersonId:actor}});
   const other={...deps,authorize:async()=>({tenantId,actorPersonId:sibling})};
   const otherChoice=(requestKey,decision)=>command({category,requestKey,decision,authorityEvidenceId:proofId});
   const check=(subject,purpose,responder)=>db.$transaction(tx=>conflict(tx,tenantId,subject,purpose,responder));
   await record(otherChoice("conflict-other-withdrawal","WITHDRAWN"),other);
   await record(command({category,requestKey:"conflict-own-refusal",decision:"DENIED"}),deps);
   assert.equal(await check(child,category,actor),true);
   assert.equal(await check(sibling,category,actor),false);
   assert.equal(await check(child,"NAME_PUBLICATION",sibling),true);
   assert.equal(await check(child,"VIDEO_PUBLICATION",actor),false);
   assert.equal(await db.$transaction(tx=>conflict(tx,"foreign-tenant",child,category,actor)),false);
   // A reviewed internal fixture can supersede its own earlier objection.
   await record(otherChoice("conflict-other-later-grant","GRANTED"),other);
   assert.equal(await check(child,category,actor),false);
   // One batch must keep latest-per-actor history independent for each purpose.
   await record(otherChoice("conflict-other-name-refusal","DENIED"),other);
   await record(command({category:"VIDEO_PUBLICATION",requestKey:"conflict-other-video-grant",decision:"GRANTED",authorityEvidenceId:proofId}),other);
   assert.equal(await check(child,["VIDEO_PUBLICATION","NAME_PUBLICATION"],actor),true);
   assert.equal(await check(child,["VIDEO_PUBLICATION"],actor),false);
   await record(otherChoice("conflict-other-name-resolved","GRANTED"),other);
   assert.equal(await check(child,["NAME_PUBLICATION","VIDEO_PUBLICATION"],actor),false);
  });
  await t.test("retirement preserves exact retries and permits a new withdrawal only",async()=>{
   await db.personConsentTemplateVersion.update({where:{id:v1.versionId},data:{status:"RETIRED"}});
   assert.equal((await record(command(),deps)).replayed,true);
   await assert.rejects(record(command({requestKey:"late-grant"}),deps));
   const beforeWithdrawal=await db.personConsentDecision.findFirstOrThrow({where:{tenantId,personId:child,category:CONSENT_CATEGORIES[0]},orderBy:{sequence:"desc"}});
   const withdrawn=await record(command({requestKey:"final-withdraw",decision:"WITHDRAWN"}),deps);assert.equal(withdrawn.sequence,beforeWithdrawal.sequence+1);
  });
 }finally{
  // This file runs only against Prisma db-push tables in disposable CI, never a migrated shared database.
  await db.personConsentRateBucket.deleteMany({where:{tenantId}});
  await db.personConsentSyntheticDelivery.deleteMany({where:{tenantId}});
  await db.personConsentReceiptAudit.deleteMany({where:{tenantId}});
  await db.personConsentReceipt.deleteMany({where:{tenantId}});
  await db.personConsentDecision.deleteMany({where:{tenantId}});
  await db.personConsentAuthorityEvidence.deleteMany({where:{tenantId}});
  await db.personConsentAuthorityReview.deleteMany({where:{tenantId}});
  await db.personConsentAuthorityDeclaration.deleteMany({where:{tenantId}});
  await db.personConsentAuthorityPolicyVersion.deleteMany({where:{tenantId}});
  await db.personConsentEmailChallenge.deleteMany({where:{tenantId}});
  await db.personConsentInvitationLink.deleteMany({where:{tenantId}});
  await db.personConsentDecision.deleteMany({where:{tenantId}});
  await db.personConsentAuthorityEvidence.deleteMany({where:{tenantId}});
  await db.personConsentTemplateVersion.deleteMany({where:{tenantId}});
  await db.person.deleteMany({where:{tenantId}});
  await db.tenant.deleteMany({where:{id:tenantId}});
  await db.$disconnect();await pool.end();
 }
});
