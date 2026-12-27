import {ConsentDecisionConflictError} from "./decision-conflict";
import {validateClubImageSelections} from "./club-images";
import {readConsentTemplateWording} from "./template-version";
import {isConsentSerializationFailure} from "./transaction-retry";
import {randomUUID} from "node:crypto";
import type {Prisma,PrismaClient} from "@prisma/client";
import {CONSENT_CATEGORIES,isConsentCategory,type ConsentCategory} from "./categories";
import {verifyConsentTemplateVersion} from "./template-version";
export type ConsentWriteOperation="APPROVE_TEMPLATE"|"RECORD_DECISION"|"ISSUE_LINK"|"VERIFY_AUTHORITY"|"APPROVE_AUTHORITY_POLICY";
export type ConsentWriteAccess={tenantId:string;actorPersonId:string};
export type ConsentWriteDependencies={
 db:Pick<PrismaClient,"$transaction">;
 /** Trusted server adapter: fresh session, active tenant and operation-specific permission.
  * Never implement this with values supplied by a public request. */
 authorize:(operation:ConsentWriteOperation,tx?:Prisma.TransactionClient)=>Promise<ConsentWriteAccess|null>;
 /** Signed-in and scheduled privileged adapters provide a live snapshot.
  * Public capability flows validate their own transaction-local binding. */
 authorizeInTransaction?:(operation:ConsentWriteOperation,tx:Prisma.TransactionClient)=>Promise<ConsentWriteAccess|null>;
 /** Trusted transaction-local gate, checked before and after every submission/replay. */
 storeReceipt?:(tx:Prisma.TransactionClient,command:ConsentSubmissionCommand,actor:ConsentWriteAccess,replayed:boolean)=>Promise<{receiptId:string}>;
 validateSubmissionAccess?:(tx:Prisma.TransactionClient,command:ConsentSubmissionCommand,actor:ConsentWriteAccess)=>Promise<void>;
};
export type ConsentDecisionCommand={
 tenantId:string;personId:string;templateVersionId:string;wordingHash:string;
 authorityEvidenceId:string;category:ConsentCategory;decision:"GRANTED"|"DENIED"|"WITHDRAWN";requestKey:string;
};
function id(value:unknown):asserts value is string{
 if(typeof value!=="string"||!value.trim()||value.length>180||/[\u0000-\u001f\u007f]/.test(value))throw Error("Invalid consent identifier");
}
function hash(value:unknown):asserts value is string{if(typeof value!=="string"||! /^[a-f0-9]{64}$/.test(value))throw Error("Invalid consent wording hash");}
async function access(operation:ConsentWriteOperation,tenantId:string,deps:ConsentWriteDependencies){
 const auth=await deps.authorize(operation);
 if(!auth||auth.tenantId!==tenantId)throw Error("Consent access denied");
 id(auth.actorPersonId);return auth;
}
/** Repeat the trusted capability check in the mutation snapshot, including
 * replays and serialization retries. The public invitation adapter still
 * validates its separate mailbox and authority binding via validateSubmissionAccess. */
export async function requireCurrentConsentAccess(deps:ConsentWriteDependencies,operation:ConsentWriteOperation,tx:Prisma.TransactionClient,expected:ConsentWriteAccess){
 if(!deps.authorizeInTransaction)return;
 const current=await deps.authorizeInTransaction(operation,tx);
 if(!current||current.tenantId!==expected.tenantId||current.actorPersonId!==expected.actorPersonId)throw Error("Consent access changed");
}
function retryable(error:unknown):boolean{
 // The adapter may expose a safe PostgreSQL abort without a top-level Prisma code.
 if(isConsentSerializationFailure(error))return true;
 if(!error||typeof error!=="object"||!("code" in error))return false;
 if(error.code!=="P2002"||!("meta" in error)||!error.meta||typeof error.meta!=="object"||!("target" in error.meta))return false;
 const target=error.meta.target;
 if(typeof target==="string")return ["ConsentDecision_subject_category_sequence_key","ConsentDecision_subject_category_request_key"].includes(target);
 return Array.isArray(target)&&target.length===4&&["tenantId","personId","category"].every(field=>target.includes(field))&&(target.includes("sequence")||target.includes("requestKey"));
}
async function serializable<T>(deps:ConsentWriteDependencies,work:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
 for(let attempt=0;;attempt++){
  try{return await deps.db.$transaction(work,{isolationLevel:"Serializable",maxWait:5000,timeout:15000});}
  catch(error){if(attempt>=2||!retryable(error))throw error;}
 }
}
async function requireActor(tx:Prisma.TransactionClient,auth:ConsentWriteAccess){
 const actor=await tx.person.findFirst({where:{tenantId:auth.tenantId,id:auth.actorPersonId,isActive:true},select:{id:true}});
 if(!actor)throw Error("Consent actor unavailable");
}
async function template(tx:Prisma.TransactionClient,tenantId:string,versionId:string,wordingHash:string){
 const record=await tx.personConsentTemplateVersion.findFirst({where:{tenantId,id:versionId},select:{id:true,tenantId:true,locale:true,wordingJson:true,wordingHash:true,status:true,approvedByPersonId:true,approvedAt:true}});
 if(!record||record.wordingHash!==wordingHash)throw Error("Consent template unavailable");
 const verified=verifyConsentTemplateVersion({tenantId,versionId},{tenantId,versionId,wording:record.wordingJson,wordingHash:record.wordingHash});
 if(verified.wording.locale!==record.locale)throw Error("Consent template locale mismatch");
 return record;
}
/** Internal service only: callers must wire a trusted operation-specific authorizer. */
export async function approveConsentTemplate(command:{tenantId:string;templateVersionId:string;wordingHash:string},deps:ConsentWriteDependencies){
 const auth=await access("APPROVE_TEMPLATE",command.tenantId,deps);
 id(command.tenantId);id(command.templateVersionId);hash(command.wordingHash);
 return serializable(deps,async tx=>{
  await requireCurrentConsentAccess(deps,"APPROVE_TEMPLATE",tx,auth);
  await requireActor(tx,auth);
  await tx.$queryRaw`SELECT "id" FROM "PersonConsentTemplateVersion" WHERE "tenantId"=${auth.tenantId} AND "id"=${command.templateVersionId} FOR UPDATE`;
  const current=await template(tx,auth.tenantId,command.templateVersionId,command.wordingHash);
  if(current.status==="APPROVED"){
   if(current.approvedByPersonId!==auth.actorPersonId||!current.approvedAt)throw Error("Conflicting consent approval");
   return {versionId:current.id,replayed:true};
  }
  if(current.status!=="DRAFT")throw Error("Consent template cannot be approved");
  await tx.personConsentTemplateVersion.update({where:{id:current.id},data:{status:"APPROVED",approvedByPersonId:auth.actorPersonId,approvedAt:new Date()}});
  return {versionId:current.id,replayed:false};
 });
}
export type ConsentSubmissionCommand=Omit<ConsentDecisionCommand,"category"|"decision"> & {
 selections:ReadonlyArray<{category:ConsentCategory;decision:"GRANTED"|"DENIED"|"WITHDRAWN"}>;
};
/** One canonical subject and wording version, committed atomically for 1–9 explicit purposes. */
export async function recordConsentSubmission(command:ConsentSubmissionCommand,deps:ConsentWriteDependencies){
 const auth=await access("RECORD_DECISION",command.tenantId,deps);
 for(const value of [command.tenantId,command.personId,command.templateVersionId,command.authorityEvidenceId,command.requestKey])id(value);
 hash(command.wordingHash);
 if(!Array.isArray(command.selections)||command.selections.length<1||command.selections.length>CONSENT_CATEGORIES.length)throw Error("Invalid consent selections");
 const requested=new Map<ConsentCategory,"GRANTED"|"DENIED"|"WITHDRAWN">();
 for(const selection of command.selections){
  if(!selection||!isConsentCategory(selection.category)||!["GRANTED","DENIED","WITHDRAWN"].includes(selection.decision)||requested.has(selection.category))throw Error("Invalid consent selections");
  requested.set(selection.category,selection.decision);
 }
 const selections=CONSENT_CATEGORIES.filter(category=>requested.has(category)).map(category=>({category,decision:requested.get(category)!}));
 return serializable(deps,async tx=>{
  await requireCurrentConsentAccess(deps,"RECORD_DECISION",tx,auth);
  await requireActor(tx,auth);
  await deps.validateSubmissionAccess?.(tx,command,auth);
  await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "tenantId"=${auth.tenantId} AND "id"=${command.personId} FOR UPDATE`;
  const person=await tx.person.findFirst({where:{tenantId:auth.tenantId,id:command.personId},select:{id:true}});
  if(!person)throw Error("Consent subject unavailable");
  const proof=await tx.personConsentAuthorityEvidence.findFirst({where:{id:command.authorityEvidenceId,tenantId:auth.tenantId,subjectPersonId:command.personId,actorPersonId:auth.actorPersonId,templateVersionId:command.templateVersionId,wordingHash:command.wordingHash},select:{id:true}});
  if(!proof)throw Error("Verified consent authority unavailable");
  // Bind the entire selected purpose set to this request, including single-purpose calls.
  const prior=await tx.personConsentDecision.findMany({where:{tenantId:auth.tenantId,personId:command.personId,requestKey:command.requestKey},take:CONSENT_CATEGORIES.length+1,select:{id:true,category:true,sequence:true,templateVersionId:true,wordingHash:true,authorityEvidenceId:true,decision:true}});
  if(prior.length){
   const indexed=new Map(prior.map(event=>[event.category,event]));
   if(prior.length!==selections.length||indexed.size!==prior.length)throw new ConsentDecisionConflictError("Conflicting consent request replay");
   const results=selections.map(selection=>{
    const event=indexed.get(selection.category);
    if(!event||event.templateVersionId!==command.templateVersionId||event.wordingHash!==command.wordingHash||event.authorityEvidenceId!==command.authorityEvidenceId||event.decision!==selection.decision)throw new ConsentDecisionConflictError("Conflicting consent request replay");
    return {category:selection.category,decisionId:event.id,sequence:event.sequence};
   });
   const receipt=await deps.storeReceipt?.(tx,command,auth,true);
   await deps.validateSubmissionAccess?.(tx,command,auth);
   return {decisions:results,replayed:true,...receipt};
  }
  const current=await template(tx,auth.tenantId,command.templateVersionId,command.wordingHash);
  if(readConsentTemplateWording(current.wordingJson).choiceMode==="CLUB_MEDIA")validateClubImageSelections(selections);
   if(current.status!=="APPROVED"&&!(current.status==="RETIRED"&&selections.every(s=>s.decision==="WITHDRAWN")))throw new ConsentDecisionConflictError("Consent template does not accept decisions");
  const results:Array<{category:ConsentCategory;decisionId:string;sequence:number}>=[];
  for(const selection of selections){
   const latest=await tx.personConsentDecision.findFirst({where:{tenantId:auth.tenantId,personId:command.personId,category:selection.category},orderBy:{sequence:"desc"},select:{sequence:true}});
   const sequence=(latest?.sequence??0)+1;
   if(!Number.isSafeInteger(sequence)||sequence>2147483647)throw Error("Consent sequence exhausted");
   const saved=await tx.personConsentDecision.create({data:{id:randomUUID(),tenantId:auth.tenantId,personId:command.personId,category:selection.category,sequence,templateVersionId:command.templateVersionId,wordingHash:command.wordingHash,authorityEvidenceId:command.authorityEvidenceId,decision:selection.decision,requestKey:command.requestKey},select:{id:true}});
   results.push({category:selection.category,decisionId:saved.id,sequence});
  }
  const receipt=await deps.storeReceipt?.(tx,command,auth,false);
  await deps.validateSubmissionAccess?.(tx,command,auth);
  return {decisions:results,replayed:false,...receipt};
 });
}
/** Single-purpose compatibility wrapper shares the same atomic request binding. */
export async function recordConsentDecision(command:ConsentDecisionCommand,deps:ConsentWriteDependencies){
 const result=await recordConsentSubmission({...command,selections:[{category:command.category,decision:command.decision}]},deps);
 return {...result.decisions[0],replayed:result.replayed};
}
