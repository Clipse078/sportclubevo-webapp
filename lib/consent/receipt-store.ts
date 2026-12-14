import {randomUUID,createPublicKey,type KeyObject} from "node:crypto";
import type {Prisma} from "@prisma/client";
import type {ConsentWriteDependencies} from "./write-service";
import {sealConsentReceipt,verifyConsentReceipt,type ConsentReceiptPayload,type SealedConsentReceipt} from "./receipt-core";
import {encryptConsentAudit,consentAuditHash,type EncryptedConsentAudit} from "./receipt-audit";
import {readAuthorityAnswer,readAuthorityPolicyWording} from "./authority-policy";
import {readConsentTemplateWording} from "./template-version";
import {normalizedConsentEmail} from "./email-code-core";
export type ConsentReceiptKeys={keyId:string;privateKey:KeyObject|string;publicKeys:Readonly<Record<string,KeyObject|string>>};
export type ConsentReceiptAuditCapture={enabled:boolean;retentionDays:number;keyId:string;key:Uint8Array;ip:string|null;source:"TRUSTED_EDGE"|"UNAVAILABLE"};
function checked(envelope:unknown,keys:ConsentReceiptKeys,tenantId:string){
 if(!envelope||typeof envelope!=="object"||!("keyId" in envelope)||typeof envelope.keyId!=="string")throw Error("Receipt unavailable");
 const publicKey=keys.publicKeys[envelope.keyId];if(!publicKey||!verifyConsentReceipt(envelope,{keyId:envelope.keyId,publicKey},tenantId))throw Error("Receipt integrity check failed");
 return envelope as SealedConsentReceipt;
}
/** Runs inside the choice transaction: any receipt/seal/audit failure rolls back every choice. */
export function consentReceiptStore(keys:ConsentReceiptKeys,audit?:ConsentReceiptAuditCapture):NonNullable<ConsentWriteDependencies["storeReceipt"]>{
 if(!keys.publicKeys[keys.keyId])throw Error("Receipt verification key unavailable");
 return async(tx,command,actor,replayed)=>{
  const prior=await tx.personConsentReceipt.findUnique({where:{tenantId_personId_requestKey:{tenantId:command.tenantId,personId:command.personId,requestKey:command.requestKey}}});
  if(prior){
   const envelope=checked(prior.envelopeJson,keys,command.tenantId);
   if(envelope.payload.subjectPersonId!==command.personId||envelope.payload.actorPersonId!==actor.actorPersonId||envelope.payload.requestKey!==command.requestKey)throw Error("Receipt scope mismatch");
   return {receiptId:prior.id};
  }
  if(replayed)throw Error("Original receipt unavailable");
  const proof=await tx.personConsentAuthorityEvidence.findFirst({where:{id:command.authorityEvidenceId,tenantId:command.tenantId,subjectPersonId:command.personId,actorPersonId:actor.actorPersonId},select:{declaration:{select:{id:true,mailboxChallengeId:true,mailboxVerifiedAt:true,responseJson:true,policyVersionId:true,policyWordingHash:true,policy:{select:{wordingJson:true}}}}}});
  const declaration=proof?.declaration;if(!declaration)throw Error("Receipt declaration unavailable");
  const [tenant,people,template,events]=await Promise.all([
   tx.tenant.findUnique({where:{id:command.tenantId},select:{name:true}}),
   tx.person.findMany({where:{tenantId:command.tenantId,id:{in:[command.personId,actor.actorPersonId]}},select:{id:true,firstName:true,lastName:true,displayName:true,email:true}}),
   tx.personConsentTemplateVersion.findFirst({where:{tenantId:command.tenantId,id:command.templateVersionId,wordingHash:command.wordingHash},select:{wordingJson:true}}),
   tx.personConsentDecision.findMany({where:{tenantId:command.tenantId,personId:command.personId,requestKey:command.requestKey},take:10,select:{category:true,decision:true,createdAt:true,authorityEvidenceId:true}}),
  ]);
  const subject=people.find(person=>person.id===command.personId),signer=people.find(person=>person.id===actor.actorPersonId),email=normalizedConsentEmail(signer?.email);
  if(!tenant||!subject||!signer||!email||!template||events.length!==command.selections.length||events.some(event=>event.authorityEvidenceId!==command.authorityEvidenceId))throw Error("Receipt source unavailable");
  const submittedAt=new Date(Math.max(...events.map(event=>event.createdAt.getTime()))),receiptId=randomUUID();
  let metadata:EncryptedConsentAudit|undefined,retainUntil:string|null=null;
  if(audit?.enabled){
   if(!Number.isInteger(audit.retentionDays)||audit.retentionDays<1||audit.retentionDays>365)throw Error("Receipt audit retention unavailable");
   retainUntil=new Date(submittedAt.getTime()+audit.retentionDays*86400000).toISOString();
   metadata=encryptConsentAudit({tenantId:command.tenantId,subjectPersonId:command.personId,receiptId,retainUntil},{ip:audit.ip,source:audit.source},audit.key,audit.keyId);
  }
  const name=(person:NonNullable<typeof subject>)=>person.displayName?.trim()||[person.firstName,person.lastName].join(" ");
  const payload:ConsentReceiptPayload={version:1,receiptId,tenantId:command.tenantId,tenantName:tenant.name,subjectPersonId:command.personId,subjectName:name(subject),actorPersonId:actor.actorPersonId,actorName:name(signer),
   submittedAt:submittedAt.toISOString(),mailboxVerifiedAt:declaration.mailboxVerifiedAt.toISOString(),mailboxChallengeId:declaration.mailboxChallengeId,verifiedEmail:email,requestKey:command.requestKey,
   template:{versionId:command.templateVersionId,wordingHash:command.wordingHash,wording:readConsentTemplateWording(template.wordingJson)},
   authority:{declarationId:declaration.id,policyVersionId:declaration.policyVersionId,wordingHash:declaration.policyWordingHash,wording:readAuthorityPolicyWording(declaration.policy.wordingJson),answer:readAuthorityAnswer(declaration.responseJson)},
   choices:events.map(event=>({category:event.category as ConsentReceiptPayload["choices"][number]["category"],decision:event.decision as ConsentReceiptPayload["choices"][number]["decision"]})),
   audit:{metadataHash:metadata?consentAuditHash(metadata):null,retainUntil}};
  const envelope=sealConsentReceipt(payload,keys.keyId,keys.privateKey);
  if(!verifyConsentReceipt(envelope,{keyId:keys.keyId,publicKey:keys.publicKeys[keys.keyId]},command.tenantId))throw Error("Receipt signing key mismatch");
  await tx.personConsentReceipt.create({data:{id:receiptId,tenantId:command.tenantId,personId:command.personId,templateVersionId:command.templateVersionId,wordingHash:command.wordingHash,authorityEvidenceId:command.authorityEvidenceId,requestKey:command.requestKey,envelopeJson:JSON.parse(JSON.stringify(envelope)) as Prisma.InputJsonValue}});
  if(metadata&&retainUntil)await tx.personConsentReceiptAudit.create({data:{receiptId,tenantId:command.tenantId,subjectPersonId:command.personId,ciphertextJson:metadata,retainUntil:new Date(retainUntil)}});
  return {receiptId};
 };
}
export function receiptPublicKey(privateKey:KeyObject|string){return createPublicKey(privateKey);}
