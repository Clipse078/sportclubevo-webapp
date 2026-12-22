import {ConsentDecisionConflictError,hasOtherRepresentativeConsentObjection} from "./decision-conflict";
import {createHash} from "node:crypto";
import type {Prisma,PrismaClient} from "@prisma/client";
import {consentLinkTokenHash,type ConsentInvitationBinding,type ConsentLinkVerification} from "./invitation-links";
import {issueConsentEmailChallenge,verifyConsentEmailChallenge,resolveConsentMailboxSession,readConsentMailboxSessionInTransaction,type ConsentEmailDependencies} from "./email-challenges";
import {hasUnresolvedConsentAuthorityReview,recordConsentAuthorityDeclaration,type ConsentDeclarationDependencies} from "./declaration-service";
import {consentDeclarationVerifier} from "./declaration-access";
import {mediaAnswer} from "./member-media-status";
import {readVerifiedConsentFormView} from "./read-form-view";
import {submitVerifiedConsentInvitation,ConsentSubmissionAccessError} from "./invitation-submission";
import {consentReceiptStore,type ConsentReceiptKeys,type ConsentReceiptAuditCapture} from "./receipt-store";
import {verifyConsentReceipt,type SealedConsentReceipt} from "./receipt-core";
import {authorityPolicyHash,readAuthorityPolicyWording} from "./authority-policy";
import {consentAudienceBasis} from "./audience";
import type {ConsentPublicJourneyDependencies} from "./public-flow-http";
/** Construct only after tenant collection policy and delivery are approved. No defaults enable collection. */
export type ConsentPublicJourneyConfiguration={
 enabled:boolean;tenantId:string;allowedOrigin:string;db:PrismaClient;
 policyVersionId:string;policyWordingHash:string;
 mail:ConsentEmailDependencies;assess:ConsentDeclarationDependencies["assess"];
 keys:ConsentReceiptKeys;audit?:ConsentReceiptAuditCapture;
 throttle:ConsentPublicJourneyDependencies["throttle"];
};
function sessionName(tenantId:string,token:string){
 const hash=consentLinkTokenHash(token);if(!hash)throw Error("Invitation unavailable");
 return "__Host-sce-consent-"+createHash("sha256").update(tenantId+":"+hash).digest("hex").slice(0,24);
}
function sessionToken(request:Request,tenantId:string,token:string){
 const name=sessionName(tenantId,token),matches=(request.headers.get("cookie")??"").split(";").map(item=>item.trim()).filter(item=>item.startsWith(name+"="));
 if(matches.length!==1)return null;const value=matches[0].slice(name.length+1);return consentLinkTokenHash(value)?value:null;
}
function scope(actual:string,config:ConsentPublicJourneyConfiguration){
 if(config.enabled!==true||actual!==config.tenantId)throw Error("Collection unavailable");
}
export function consentPublicJourneyDependencies(request:Request,config:ConsentPublicJourneyConfiguration):ConsentPublicJourneyDependencies{
 const {db,mail}=config;
 function verifier(token:string){return consentDeclarationVerifier(token,sessionToken(request,config.tenantId,token),{mail,policyVersionId:config.policyVersionId,policyWordingHash:config.policyWordingHash});}
 async function identity(tenantId:string,token:string){scope(tenantId,config);return resolveConsentMailboxSession(tenantId,token,sessionToken(request,tenantId,token),mail);}
 // Recheck the mailbox after personalized reads. The outer public request has
 // already been throttled; this is a bounded, read-only consistency gate.
 type MailboxIdentity=NonNullable<Awaited<ReturnType<typeof identity>>>;
 // Reuse the same exact read-only declaration gate for the final choices view
 // and the pre/post submission checks. Do not mint another proof in the read gate.
 async function declarationProblem(tx:Prisma.TransactionClient,current:MailboxIdentity,evidenceId:string,expectedReceipt?:{declarationId:string;validUntil:Date}){
  const {tenantId,subjectPersonId,responderPersonId,templateVersionId,wordingHash}=current;
  if(await hasUnresolvedConsentAuthorityReview(tx,tenantId,subjectPersonId))return "Authority review required";
  const proof=await tx.personConsentAuthorityEvidence.findFirst({
   where:{tenantId,id:evidenceId,subjectPersonId,actorPersonId:responderPersonId,templateVersionId,wordingHash,
    authorityPolicyId:config.policyVersionId,declaration:{tenantId,invitationId:current.invitationId,mailboxChallengeId:current.challengeId,
     mailboxVerifiedAt:current.mailboxVerifiedAt,policyVersionId:config.policyVersionId,policyWordingHash:config.policyWordingHash,policy:{status:"APPROVED"}}},
   select:{declarationId:true,authorityReviewId:true,validUntil:true},
  });
  // The proof must still point to the latest declaration for this verified session.
  // A later refusal of signing intent (DECLINED) is not an unresolved staff hold.
  const declaration=await tx.personConsentAuthorityDeclaration.findFirst({
   where:{tenantId,invitationId:current.invitationId,mailboxChallengeId:current.challengeId,
    policyVersionId:config.policyVersionId,policyWordingHash:config.policyWordingHash},
   orderBy:[{createdAt:"desc"},{id:"desc"}],
   select:{id:true,outcome:true,policy:{select:{status:true,wordingJson:true}},reviews:{orderBy:{sequence:"desc"},take:1,select:{id:true,decision:true}}},
  });
  if(!proof?.declarationId||expectedReceipt&&(proof.declarationId!==expectedReceipt.declarationId||!proof.validUntil||+proof.validUntil!==+expectedReceipt.validUntil)||!declaration||declaration.id!==proof.declarationId||declaration.policy.status!=="APPROVED"||
   authorityPolicyHash(readAuthorityPolicyWording(declaration.policy.wordingJson))!==config.policyWordingHash)return "Consent mailbox declaration changed";
  const latestReview=declaration.reviews[0],outcome=declaration.outcome;
  if((latestReview?.id??null)!==proof.authorityReviewId||latestReview&&latestReview.decision!=="APPROVED"||
   outcome==="DECLINED"||outcome==="WAITING_REVIEW"||outcome!=="ACCEPTED"&&latestReview?.decision!=="APPROVED")return "Consent authority review changed";
  return null;
 }
 async function currentMailbox(tenantId:string,token:string,binding:ConsentInvitationBinding,previous?:MailboxIdentity,proof?:ConsentLinkVerification,expectedDeclarationId?:string){
  const tokenHash=consentLinkTokenHash(token),sessionHash=consentLinkTokenHash(sessionToken(request,tenantId,token));
  if(!tokenHash||!sessionHash)return null;
  const current=await mail.db.$transaction(async tx=>{
   const observed=await readConsentMailboxSessionInTransaction(tx,tenantId,tokenHash,sessionHash,mail);
   const exact=(expected:ConsentInvitationBinding)=>observed&&observed.tenantId===expected.tenantId&&observed.invitationId===expected.invitationId&&
    observed.subjectPersonId===expected.subjectPersonId&&observed.responderPersonId===expected.responderPersonId&&
    observed.templateVersionId===expected.templateVersionId&&observed.wordingHash===expected.wordingHash;
   if(!observed||!exact(binding)||previous&&(!exact(previous)||observed.challengeId!==previous.challengeId||+observed.mailboxVerifiedAt!==+previous.mailboxVerifiedAt))return null;
   if(proof&&(proof.invitationId!==observed.invitationId||await declarationProblem(tx,observed,proof.authorityEvidenceId,expectedDeclarationId===undefined?undefined:{declarationId:expectedDeclarationId,validUntil:proof.validUntil})))return null;
   return observed;
  },{isolationLevel:"RepeatableRead"});
  const checkedAt=mail.now();
  return current&&Number.isFinite(+checkedAt)&&current.expiresAt>checkedAt&&(!proof||proof.validUntil>checkedAt)?current:null;
 }
 async function personalView(tenantId:string,token:string,previous?:MailboxIdentity){
  let binding:ConsentInvitationBinding|undefined,verifiedProof:ConsentLinkVerification|undefined;
  const verify=verifier(token);
  const view=await readVerifiedConsentFormView(tenantId,token,{db,now:mail.now,verifyAuthority:async candidate=>{
   const proof=await verify(candidate);if(proof){binding=candidate;verifiedProof=proof;}return proof;
  }});
  if(!view||!binding||!verifiedProof)return {view:null,stale:false};
  // Only disclose the verified responder's own latest decision for this exact child and version.
  const owner=binding as ConsentInvitationBinding;
  if(view.wording.choiceMode==="CLUB_MEDIA")view.currentAnswer=await mediaAnswer(db,tenantId,owner.subjectPersonId,owner);
  const current=await currentMailbox(tenantId,token,binding,previous,verifiedProof),deadline=Date.parse(view.expiresAt);
  const checkedAt=mail.now();
  const live=current&&Number.isFinite(deadline)&&Number.isFinite(+checkedAt)&&deadline>+checkedAt&&deadline<=+current.expiresAt;
  return {view:live?view:null,stale:!live};
 }
 return {
  allowedOrigin:config.allowedOrigin,throttle:async(r,hash)=>{scope(config.tenantId,config);return config.throttle(r,hash);},
  readView:async(tenantId,token)=>{scope(tenantId,config);return (await personalView(tenantId,token)).view;},
  state:async(_r,tenantId,token)=>{
   const who=await identity(tenantId,token);if(!who)return {stage:"EMAIL_REQUIRED"};
   const {view,stale}=await personalView(tenantId,token,who);
   if(stale)return {stage:"EMAIL_REQUIRED"};
   if(view)return {stage:"CHOICES",view};
   const declaration=await db.personConsentAuthorityDeclaration.findFirst({where:{tenantId,invitationId:who.invitationId,mailboxChallengeId:who.challengeId,policyVersionId:config.policyVersionId,policyWordingHash:config.policyWordingHash},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{outcome:true}});
   if(declaration){
    if(!await currentMailbox(tenantId,token,who,who))return {stage:"EMAIL_REQUIRED"};
    return {stage:declaration.outcome==="DECLINED"?"DECLINED":"REVIEW_REQUIRED"};
   }
   const [policy,people]=await Promise.all([
    db.personConsentAuthorityPolicyVersion.findFirst({where:{tenantId,id:config.policyVersionId,wordingHash:config.policyWordingHash,status:"APPROVED"},select:{wordingJson:true}}),
    db.person.findMany({where:{tenantId,id:{in:[who.subjectPersonId,who.responderPersonId]},isActive:true},select:{id:true,displayName:true,firstName:true,lastName:true}}),
   ]);
   const subject=people.find(person=>person.id===who.subjectPersonId),responder=people.find(person=>person.id===who.responderPersonId);
   if(!policy||!subject||!responder)return {stage:"UNAVAILABLE"};
   const wording=readAuthorityPolicyWording(policy.wordingJson);if(authorityPolicyHash(wording)!==config.policyWordingHash)return {stage:"UNAVAILABLE"};
   const current=await currentMailbox(tenantId,token,who,who);
   if(!current)return {stage:"EMAIL_REQUIRED"};
   const name=(person:NonNullable<typeof subject>)=>person.displayName?.trim()||[person.firstName,person.lastName].join(" ");
   return {stage:"DECLARATION",view:{sessionKey:createHash("sha256").update(JSON.stringify([current.invitationId,current.challengeId,current.expiresAt.toISOString()])).digest("hex"),expiresAt:current.expiresAt.toISOString(),subjectName:name(subject),responderName:name(responder),basis:consentAudienceBasis(current.subjectPersonId,current.responderPersonId),policyVersionId:config.policyVersionId,policyWordingHash:config.policyWordingHash,wording}};
  },
  sendCode:async(_r,tenantId,token)=>{scope(tenantId,config);await issueConsentEmailChallenge(tenantId,token,mail);return true;},
  verifyCode:async(_r,tenantId,token,code)=>{
   scope(tenantId,config);const tokenHash=consentLinkTokenHash(token);if(!tokenHash)return {ok:false};
   const invitation=await db.personConsentInvitationLink.findFirst({where:{tenantId,tokenHash,revokedAt:null,expiresAt:{gt:mail.now()}},select:{id:true}});
   if(!invitation)return {ok:false};
   const challenge=await db.personConsentEmailChallenge.findFirst({where:{tenantId,invitationId:invitation.id,deliveryState:"SENT",invalidatedAt:null},orderBy:{createdAt:"desc"},select:{id:true}});
   if(!challenge)return {ok:false};
   const verified=await verifyConsentEmailChallenge(tenantId,token,challenge.id,code,mail);if(!verified)return {ok:false};
   const seconds=Math.max(0,Math.min(900,Math.floor((verified.expiresAt.getTime()-mail.now().getTime())/1000)));
   return {ok:true,sessionCookie:sessionName(tenantId,token)+"="+verified.sessionToken+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+seconds};
  },
  declare:async(_r,tenantId,token,input)=>{
   scope(tenantId,config);
   const result=await recordConsentAuthorityDeclaration({tenantId,invitationToken:token,mailboxSessionToken:sessionToken(request,tenantId,token),policyVersionId:config.policyVersionId,policyWordingHash:config.policyWordingHash,requestKey:input.requestKey,answer:input.answer},{mail,assess:config.assess});
   if(!["ACCEPTED","REVIEW_REQUIRED","WAITING_REVIEW","DECLINED"].includes(result.outcome))return {ok:false};
   return {ok:true,outcome:result.outcome as "ACCEPTED"|"REVIEW_REQUIRED"|"WAITING_REVIEW"|"DECLINED"};
  },
  submit:async(tenantId,token,answers)=>{
   const who=await identity(tenantId,token);if(!who)return {ok:false,reason:"unavailable"};
   const tokenHash=consentLinkTokenHash(token),sessionHash=consentLinkTokenHash(sessionToken(request,tenantId,token));
   if(!tokenHash||!sessionHash)return {ok:false,reason:"unavailable"};
   const verify=verifier(token);
   let verifiedProof:ConsentLinkVerification|undefined;
   const result=await submitVerifiedConsentInvitation(tenantId,token,answers,{db,now:mail.now,verifyAuthority:async binding=>{
    const proof=await verify(binding);if(proof)verifiedProof=proof;return proof;
   },storeReceipt:consentReceiptStore(config.keys,config.audit),validateAuthority:async(tx,command,actor)=>{
    // Runs before and after decisions/replay and receipt storage in the same serializable transaction.
    // A proof minted before a mailbox change, resend or expiry must not authorize a new signed receipt.
    const current=await readConsentMailboxSessionInTransaction(tx,tenantId,tokenHash,sessionHash,mail);
    if(!current||current.invitationId!==who.invitationId||current.challengeId!==who.challengeId||
     current.subjectPersonId!==command.personId||current.responderPersonId!==actor.actorPersonId||
     current.templateVersionId!==command.templateVersionId||current.wordingHash!==command.wordingHash||
     +current.mailboxVerifiedAt!==+who.mailboxVerifiedAt)throw new ConsentSubmissionAccessError("Consent mailbox verification changed");
    const problem=await declarationProblem(tx,current,command.authorityEvidenceId);
    if(problem==="Authority review required")throw Error(problem);
    if(problem)throw new ConsentSubmissionAccessError(problem);
    const grantedCategories=command.selections.filter(item=>item.decision==="GRANTED").map(item=>item.category);
    if(await hasOtherRepresentativeConsentObjection(tx,tenantId,command.personId,grantedCategories,actor.actorPersonId))throw new ConsentDecisionConflictError("Conflicting representative decision requires review");
    const checkedAt=mail.now();
    if(!Number.isFinite(+checkedAt)||current.expiresAt<=checkedAt)throw new ConsentSubmissionAccessError("Consent mailbox verification expired");
   }});
   if(!result.receiptId)throw Error("Receipt unavailable");
   const saved=await db.personConsentReceipt.findFirst({where:{id:result.receiptId,tenantId,personId:who.subjectPersonId,authority:{actorPersonId:who.responderPersonId}},select:{envelopeJson:true}});
   if(!saved)throw Error("Receipt unavailable");
   const envelope=saved.envelopeJson as unknown as SealedConsentReceipt,key=config.keys.publicKeys[envelope.keyId];
   if(!key||!verifyConsentReceipt(envelope,{keyId:envelope.keyId,publicKey:key},tenantId))throw Error("Receipt unavailable");
   // The seal authenticates its payload, not its correspondence to this database row
   // and submission. Bind the whole requested choice set, independently of ordering.
   const payload=envelope.payload,requested=new Map(answers.selections.map(item=>[item.category,item.decision]));
   if(payload.receiptId!==result.receiptId||payload.subjectPersonId!==who.subjectPersonId||
    payload.actorPersonId!==who.responderPersonId||payload.requestKey!==answers.requestKey||
    payload.template.versionId!==who.templateVersionId||payload.template.wordingHash!==who.wordingHash||
    payload.mailboxChallengeId!==who.challengeId||payload.mailboxVerifiedAt!==who.mailboxVerifiedAt.toISOString()||
    payload.authority.policyVersionId!==config.policyVersionId||payload.authority.wordingHash!==config.policyWordingHash||
    payload.choices.length!==requested.size||payload.choices.some(item=>requested.get(item.category)!==item.decision))throw Error("Receipt unavailable");
   // The decision may already be committed. Never undo it or mint another
   // receipt here; deny disclosure if the current mailbox/proof has changed
   // while loading the saved envelope. A retry still uses the original request.
   if(!verifiedProof||!await currentMailbox(tenantId,token,who,who,verifiedProof,payload.authority.declarationId))throw Error("Receipt unavailable");
   return {ok:true,receipt:envelope};
  },
 };
}
