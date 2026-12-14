import {randomUUID} from "node:crypto";
import type {Prisma,PrismaClient} from "@prisma/client";
import {isConsentCategory,type ConsentCategory} from "./categories";
import {verifyConsentTemplateVersion} from "./template-version";
export type ConsentWriteOperation="APPROVE_TEMPLATE"|"RECORD_DECISION";
export type ConsentWriteAccess={tenantId:string;actorPersonId:string};
export type ConsentWriteDependencies={
 db:Pick<PrismaClient,"$transaction">;
 /** Trusted server adapter: fresh session, active tenant and operation-specific permission.
  * Never implement this with values supplied by a public request. */
 authorize:(operation:ConsentWriteOperation)=>Promise<ConsentWriteAccess|null>;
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
function retryable(error:unknown):boolean{
 if(!error||typeof error!=="object"||!("code" in error))return false;
 if(error.code==="P2034")return true;
 if(error.code!=="P2002"||!("meta" in error)||!error.meta||typeof error.meta!=="object"||!("target" in error.meta))return false;
 const target=error.meta.target;
 if(typeof target==="string")return ["ConsentDecision_subject_category_sequence_key","ConsentDecision_subject_category_request_key"].includes(target);
 return Array.isArray(target)&&target.length===4&&["tenantId","personId","category"].every(field=>target.includes(field))&&(target.includes("sequence")||target.includes("requestKey"));
}
async function serializable<T>(deps:ConsentWriteDependencies,work:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
 for(let attempt=0;;attempt++){
  try{return await deps.db.$transaction(work,{isolationLevel:"Serializable"});}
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
/** One purpose per command. Independent commands must not be advertised as an atomic form batch. */
export async function recordConsentDecision(command:ConsentDecisionCommand,deps:ConsentWriteDependencies){
 const auth=await access("RECORD_DECISION",command.tenantId,deps);
 for(const value of [command.tenantId,command.personId,command.templateVersionId,command.authorityEvidenceId,command.requestKey])id(value);
 hash(command.wordingHash);
 if(!isConsentCategory(command.category)||!["GRANTED","DENIED","WITHDRAWN"].includes(command.decision))throw Error("Invalid consent decision");
 return serializable(deps,async tx=>{
  await requireActor(tx,auth);
  // Serialize concurrent commands for this canonical subject without granting a role.
  await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "tenantId"=${auth.tenantId} AND "id"=${command.personId} FOR UPDATE`;
  const person=await tx.person.findFirst({where:{tenantId:auth.tenantId,id:command.personId},select:{id:true}});
  if(!person)throw Error("Consent subject unavailable");
  const proof=await tx.personConsentAuthorityEvidence.findFirst({where:{id:command.authorityEvidenceId,tenantId:auth.tenantId,subjectPersonId:command.personId,actorPersonId:auth.actorPersonId,templateVersionId:command.templateVersionId,wordingHash:command.wordingHash},select:{id:true}});
  if(!proof)throw Error("Verified consent authority unavailable");
  // An exact retry may succeed after retirement; it does not create another decision.
  const prior=await tx.personConsentDecision.findFirst({where:{tenantId:auth.tenantId,personId:command.personId,category:command.category,requestKey:command.requestKey},select:{id:true,sequence:true,templateVersionId:true,wordingHash:true,authorityEvidenceId:true,decision:true}});
  if(prior){
   if(prior.templateVersionId!==command.templateVersionId||prior.wordingHash!==command.wordingHash||prior.authorityEvidenceId!==command.authorityEvidenceId||prior.decision!==command.decision)throw Error("Conflicting consent request replay");
   return {decisionId:prior.id,sequence:prior.sequence,replayed:true};
  }
  const current=await template(tx,auth.tenantId,command.templateVersionId,command.wordingHash);
  if(current.status!=="APPROVED"&&!(command.decision==="WITHDRAWN"&&current.status==="RETIRED"))throw Error("Consent template does not accept decisions");
  const latest=await tx.personConsentDecision.findFirst({where:{tenantId:auth.tenantId,personId:command.personId,category:command.category},orderBy:{sequence:"desc"},select:{sequence:true}});
  const sequence=(latest?.sequence??0)+1;
  if(!Number.isSafeInteger(sequence)||sequence>2147483647)throw Error("Consent sequence exhausted");
  const saved=await tx.personConsentDecision.create({data:{id:randomUUID(),tenantId:auth.tenantId,personId:command.personId,category:command.category,sequence,templateVersionId:command.templateVersionId,wordingHash:command.wordingHash,authorityEvidenceId:command.authorityEvidenceId,decision:command.decision,requestKey:command.requestKey},select:{id:true}});
  return {decisionId:saved.id,sequence,replayed:false};
 });
}
