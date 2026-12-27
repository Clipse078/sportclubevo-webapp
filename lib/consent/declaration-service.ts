import {requireCurrentConsentAccess} from "./write-service";
import {isConsentSerializationFailure} from "./transaction-retry";
import {createHash,randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {consentLinkTokenHash} from "./invitation-links";
import {readConsentMailboxSessionInTransaction,type ConsentEmailDependencies} from "./email-challenges";
import {authorityPolicyHash,readAuthorityPolicyWording,readAuthorityAnswer,evaluateAuthorityAnswer,type ConsentAuthorityFacts} from "./authority-policy";
import type {ConsentWriteDependencies,ConsentWriteAccess} from "./write-service";
const validId=(value:unknown)=>typeof value==="string"&&Boolean(value.trim())&&value.length<=180&&!/[\u0000-\u001f\u007f]/.test(value);
function clock(now:()=>Date){const date=now();if(!(date instanceof Date)||!Number.isFinite(date.getTime()))throw Error("Authority service clock unavailable");return date;}
function retryable(error:unknown){
 // Driver adapters can report a confirmed transaction abort without a Prisma code.
 if(isConsentSerializationFailure(error))return true;
 if(!error||typeof error!=="object"||!("code" in error))return false;
 if(error.code!=="P2002"||!("meta" in error)||!error.meta||typeof error.meta!=="object"||!("target" in error.meta))return false;
 const target=error.meta.target;
 if(typeof target==="string")return ["AuthorityDeclaration_request_key","AuthorityReview_sequence_key","AuthorityReview_request_key"].includes(target);
 return Array.isArray(target)&&target.includes("tenantId")&&(target.includes("invitationId")||target.includes("declarationId"))&&(target.includes("requestKey")||target.includes("sequence"));
}
async function transact<T>(db:ConsentWriteDependencies["db"],work:(tx:Prisma.TransactionClient)=>Promise<T>){
 for(let attempt=0;;attempt++){try{return await db.$transaction(work,{isolationLevel:"Serializable"});}catch(error){if(attempt>=2||!retryable(error))throw error;}}
}
async function requireReviewer(tx:Prisma.TransactionClient,access:ConsentWriteAccess){
 const person=await tx.person.findFirst({where:{id:access.actorPersonId,tenantId:access.tenantId,isActive:true},select:{id:true}});
 if(!person)throw Error("Authority reviewer unavailable");
}
async function approvedPolicy(tx:Prisma.TransactionClient,tenantId:string,versionId:string,wordingHash:string,allowDraft=false){
 const policy=await tx.personConsentAuthorityPolicyVersion.findFirst({where:{tenantId,id:versionId,wordingHash},select:{id:true,locale:true,status:true,wordingJson:true,wordingHash:true,approvedByPersonId:true,approvedAt:true}});
 if(!policy||!allowDraft&&policy.status!=="APPROVED")throw Error("Authority policy unavailable");
 const wording=readAuthorityPolicyWording(policy.wordingJson);
 if(authorityPolicyHash(wording)!==wordingHash||wording.locale!==policy.locale)throw Error("Authority policy integrity mismatch");
 return {policy,wording};
}
export async function approveConsentAuthorityPolicy(command:{tenantId:string;policyVersionId:string;wordingHash:string},deps:ConsentWriteDependencies&{now:()=>Date}){
 const access=await deps.authorize("APPROVE_AUTHORITY_POLICY");
 if(!access||access.tenantId!==command.tenantId)throw Error("Authority policy access denied");
 if(!validId(command.tenantId)||!validId(command.policyVersionId)||!/^[a-f0-9]{64}$/.test(command.wordingHash))throw Error("Invalid authority policy");
 return transact(deps.db,async tx=>{
  await requireCurrentConsentAccess(deps,"APPROVE_AUTHORITY_POLICY",tx,access);
  await requireReviewer(tx,access);
  await tx.$queryRaw`SELECT "id" FROM "PersonConsentAuthorityPolicyVersion" WHERE "tenantId"=${access.tenantId} AND "id"=${command.policyVersionId} FOR UPDATE`;
  const {policy}=await approvedPolicy(tx,access.tenantId,command.policyVersionId,command.wordingHash,true);
  if(policy.status==="APPROVED"){if(policy.approvedByPersonId!==access.actorPersonId)throw Error("Conflicting authority policy approval");return {replayed:true};}
  if(policy.status!=="DRAFT")throw Error("Authority policy cannot be approved");
  await tx.personConsentAuthorityPolicyVersion.update({where:{id:policy.id},data:{status:"APPROVED",approvedByPersonId:access.actorPersonId,approvedAt:clock(deps.now)}});
  return {replayed:false};
 });
}
/** All unresolved/rejected child cases block self-service, across responders and invitation versions. */
export async function hasUnresolvedConsentAuthorityReview(tx:Prisma.TransactionClient,tenantId:string,subjectPersonId:string){
 const cases=await tx.personConsentAuthorityDeclaration.findMany({where:{tenantId,invitation:{subjectPersonId},OR:[{outcome:"REVIEW_REQUIRED"},{reviews:{some:{decision:"REJECTED"}}}]},take:101,select:{reviews:{orderBy:{sequence:"desc"},take:1,select:{decision:true}}}});
 return cases.length>100||cases.some(item=>item.reviews[0]?.decision!=="APPROVED");
}
export type ConsentAuthorityAssessmentBinding={tenantId:string;subjectPersonId:string;responderPersonId:string;templateVersionId:string;wordingHash:string;policyVersionId:string;policyWordingHash:string;invitationId:string;mailboxChallengeId:string;mailboxVerifiedAt:Date;checkedAt:Date};
export type ConsentDeclarationDependencies={
 mail:ConsentEmailDependencies;
 /** Short server/DB policy assessment; no client facts, country/age shortcut or external network call. */
 assess:(tx:Prisma.TransactionClient,binding:ConsentAuthorityAssessmentBinding)=>Promise<Pick<ConsentAuthorityFacts,"subjectRights"|"expectedResponder">>;
};
export async function recordConsentAuthorityDeclaration(command:{tenantId:string;invitationToken:unknown;mailboxSessionToken:unknown;policyVersionId:string;policyWordingHash:string;requestKey:string;answer:unknown},deps:ConsentDeclarationDependencies){
 const tokenHash=consentLinkTokenHash(command.invitationToken),sessionHash=consentLinkTokenHash(command.mailboxSessionToken);
 if(!tokenHash||!sessionHash||![command.tenantId,command.policyVersionId,command.requestKey].every(validId)||!/^[a-f0-9]{64}$/.test(command.policyWordingHash))throw Error("Authority declaration unavailable");
 const answer=readAuthorityAnswer(command.answer);
 if(!await deps.mail.throttle({phase:"SESSION",tenantId:command.tenantId,tokenHash}))throw Error("Authority declaration unavailable");
 return transact(deps.mail.db,async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "PersonConsentInvitationLink" WHERE "tenantId"=${command.tenantId} AND "tokenHash"=${tokenHash} FOR UPDATE`;
  const identity=await readConsentMailboxSessionInTransaction(tx,command.tenantId,tokenHash,sessionHash,deps.mail);
  if(!identity)throw Error("Authority declaration mailbox unavailable");
  const fingerprint=createHash("sha256").update(JSON.stringify([identity.tenantId,identity.invitationId,identity.challengeId,command.policyVersionId,command.policyWordingHash,answer])).digest("hex");
  const prior=await tx.personConsentAuthorityDeclaration.findFirst({where:{tenantId:identity.tenantId,invitationId:identity.invitationId,requestKey:command.requestKey},select:{id:true,fingerprint:true,outcome:true}});
  if(prior&&prior.fingerprint!==fingerprint)throw Error("Conflicting authority declaration replay");
  const {wording}=await approvedPolicy(tx,identity.tenantId,command.policyVersionId,command.policyWordingHash);
  if(prior){
   // An exact retry acknowledges the historical record, not a current grant.
   // It must still be within the valid mailbox window and current policy.
   if(identity.expiresAt<=clock(deps.mail.now))throw Error("Authority declaration mailbox expired");
   return {declarationId:prior.id,outcome:prior.outcome,replayed:true};
  }
  const person=await tx.person.findFirst({where:{tenantId:identity.tenantId,id:identity.responderPersonId,isActive:true},select:{firstName:true,lastName:true,displayName:true}});
  if(!person)throw Error("Authority responder unavailable");
  const assessed=await deps.assess(tx,{tenantId:identity.tenantId,subjectPersonId:identity.subjectPersonId,responderPersonId:identity.responderPersonId,templateVersionId:identity.templateVersionId,wordingHash:identity.wordingHash,policyVersionId:command.policyVersionId,policyWordingHash:command.policyWordingHash,invitationId:identity.invitationId,mailboxChallengeId:identity.challengeId,mailboxVerifiedAt:identity.mailboxVerifiedAt,checkedAt:clock(deps.mail.now)});
  const expectedNames=[person.displayName,[person.firstName,person.lastName].join(" ")].filter((name):name is string=>Boolean(name?.trim()));
  const facts:ConsentAuthorityFacts={expectedNames,subjectRights:assessed?.subjectRights==="SATISFIED"?"SATISFIED":"REVIEW_REQUIRED",expectedResponder:assessed?.expectedResponder===true,hasOpenReview:await hasUnresolvedConsentAuthorityReview(tx,identity.tenantId,identity.subjectPersonId)};
  const evaluation=evaluateAuthorityAnswer(wording,answer,facts,identity.subjectPersonId===identity.responderPersonId);
  const date=clock(deps.mail.now);if(identity.expiresAt<=date)throw Error("Authority declaration mailbox expired");
  const declaration=await tx.personConsentAuthorityDeclaration.create({data:{id:randomUUID(),tenantId:identity.tenantId,invitationId:identity.invitationId,mailboxChallengeId:identity.challengeId,mailboxVerifiedAt:identity.mailboxVerifiedAt,policyVersionId:command.policyVersionId,policyWordingHash:command.policyWordingHash,responseJson:answer,assessmentJson:{expectedNames,subjectRights:facts.subjectRights,expectedResponder:facts.expectedResponder,hasOpenReview:facts.hasOpenReview},fingerprint,outcome:evaluation.outcome,reviewReasonsJson:evaluation.reasons,requestKey:command.requestKey,createdAt:date},select:{id:true}});
  if(identity.expiresAt<=clock(deps.mail.now))throw Error("Authority declaration mailbox expired");
  return {declarationId:declaration.id,outcome:evaluation.outcome,replayed:false};
 });
}
export async function reviewConsentAuthorityDeclaration(command:{tenantId:string;subjectPersonId?:string;declarationId:string;decision:"APPROVED"|"REJECTED";reason:string;requestKey:string;expectedSequence?:number;resolution:{authorityConfirmed:boolean;objectionResolved:boolean;subjectRightsSatisfied:boolean}},deps:ConsentWriteDependencies){
 const access=await deps.authorize("VERIFY_AUTHORITY");
 if(!access||access.tenantId!==command.tenantId)throw Error("Authority review access denied");
 if((command.subjectPersonId!==undefined&&!validId(command.subjectPersonId))||![command.tenantId,command.declarationId,command.requestKey].every(validId)||!["APPROVED","REJECTED"].includes(command.decision)||typeof command.reason!=="string"||!command.reason.trim()||command.reason.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(command.reason))throw Error("Invalid authority review");
 if(command.expectedSequence!==undefined&&(!Number.isSafeInteger(command.expectedSequence)||command.expectedSequence<0))throw Error("Invalid authority review sequence");
 const resolution=command.resolution;
 if(!resolution||Object.keys(resolution).length!==3||typeof resolution.authorityConfirmed!=="boolean"||typeof resolution.objectionResolved!=="boolean"||typeof resolution.subjectRightsSatisfied!=="boolean")throw Error("Invalid authority review resolution");
 return transact(deps.db,async tx=>{
  await requireCurrentConsentAccess(deps,"VERIFY_AUTHORITY",tx,access);
  await requireReviewer(tx,access);
  await tx.$queryRaw`SELECT "id" FROM "PersonConsentAuthorityDeclaration" WHERE "tenantId"=${access.tenantId} AND "id"=${command.declarationId} FOR UPDATE`;
  const declaration=await tx.personConsentAuthorityDeclaration.findFirst({where:{id:command.declarationId,tenantId:access.tenantId},select:{id:true,invitationId:true,outcome:true,reviewReasonsJson:true}});
  if(!declaration||!["ACCEPTED","REVIEW_REQUIRED"].includes(declaration.outcome))throw Error("Authority review unavailable");
  const binding=await tx.personConsentInvitationLink.findFirst({where:{tenantId:access.tenantId,id:declaration.invitationId,...(command.subjectPersonId?{subjectPersonId:command.subjectPersonId}:{})},select:{subjectPersonId:true,responderPersonId:true}});
  if(!binding||binding.responderPersonId===access.actorPersonId||binding.subjectPersonId===access.actorPersonId)throw Error("Independent authority reviewer required");
  if(command.decision==="APPROVED"&&(!resolution.authorityConfirmed||!resolution.objectionResolved||!resolution.subjectRightsSatisfied))throw Error("Authority review needs explicit resolution");
  const resolutionJson={authorityConfirmed:resolution.authorityConfirmed,objectionResolved:resolution.objectionResolved,subjectRightsSatisfied:resolution.subjectRightsSatisfied};
  const prior=await tx.personConsentAuthorityReview.findFirst({where:{tenantId:access.tenantId,declarationId:declaration.id,requestKey:command.requestKey}});
  if(prior){if(prior.decision!==command.decision||prior.reason!==command.reason||prior.reviewerPersonId!==access.actorPersonId||(!prior.resolutionJson||typeof prior.resolutionJson!=="object"||Array.isArray(prior.resolutionJson)||Object.keys(prior.resolutionJson).length!==3||prior.resolutionJson.authorityConfirmed!==resolution.authorityConfirmed||prior.resolutionJson.objectionResolved!==resolution.objectionResolved||prior.resolutionJson.subjectRightsSatisfied!==resolution.subjectRightsSatisfied))throw Error("Conflicting authority review replay");return {reviewId:prior.id,sequence:prior.sequence,replayed:true};}
  const latest=await tx.personConsentAuthorityReview.findFirst({where:{tenantId:access.tenantId,declarationId:declaration.id},orderBy:{sequence:"desc"},select:{sequence:true}});
  if(command.expectedSequence!==undefined&&(latest?.sequence??0)!==command.expectedSequence)throw Error("Authority review changed");
  const sequence=(latest?.sequence??0)+1;if(sequence>2147483647)throw Error("Authority review sequence exhausted");
  const review=await tx.personConsentAuthorityReview.create({data:{id:randomUUID(),tenantId:access.tenantId,declarationId:declaration.id,reviewerPersonId:access.actorPersonId,sequence,decision:command.decision,resolutionJson,reason:command.reason,requestKey:command.requestKey},select:{id:true}});
  return {reviewId:review.id,sequence,replayed:false};
 });
}
