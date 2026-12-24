import {randomUUID} from "node:crypto";
import {isConsentSerializationFailure} from "./transaction-retry";
import type {Prisma,PrismaClient} from "@prisma/client";
import {consentLinkTokenHash} from "./invitation-links";
import {normalizedConsentEmail,consentRecipientHash,createConsentEmailCode,matchesConsentEmailCode,createConsentMailboxSession} from "./email-code-core";
import {csvSelfDeliveryBinding,csvGuardianDeliveryBinding,issuedConsentDeliveryMailbox} from "./self-recipient-routing";
export type ConsentEmailDependencies={
 db:Pick<PrismaClient,"$transaction">;now:()=>Date;deliveryEnabled:boolean;activeSecretVersion:string;
 secret:(version:string)=>Uint8Array|undefined;
 throttle:(input:{phase:"ISSUE"|"VERIFY"|"SESSION";tenantId:string;tokenHash:string})=>Promise<boolean>;
 /** Explicitly enabled test/approved delivery adapter; raw recipient and code never leave this callback. */
 deliver:(input:{recipient:string;code:string;expiresAt:Date})=>Promise<void>;
};
const validId=(value:unknown):value is string=>typeof value==="string"&&Boolean(value.trim())&&value.length<=180&&!/[\u0000-\u001f\u007f]/.test(value);
function now(deps:ConsentEmailDependencies){const value=deps.now();if(!(value instanceof Date)||!Number.isFinite(value.getTime()))throw Error("Consent email unavailable");return value;}
function secret(deps:ConsentEmailDependencies,version:string){if(!/^[a-zA-Z0-9_-]{1,80}$/.test(version))throw Error("Consent email unavailable");const value=deps.secret(version);if(!value||value.byteLength<32)throw Error("Consent email unavailable");return value;}
async function transaction<T>(deps:ConsentEmailDependencies,work:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
 for(let attempt=0;;attempt++){try{return await deps.db.$transaction(work,{isolationLevel:"Serializable"});}catch(error){if(attempt>=2||!isConsentSerializationFailure(error))throw error;}}
}
async function invitation(tx:Prisma.TransactionClient,tenantId:string,tokenHash:string,date:Date){
 return tx.personConsentInvitationLink.findFirst({where:{tenantId,tokenHash,revokedAt:null,expiresAt:{gt:date},template:{status:{in:["APPROVED","RETIRED"]}}},select:{id:true,tenantId:true,responderPersonId:true,subjectPersonId:true,templateVersionId:true,wordingHash:true,expiresAt:true,deliveries:{take:1,select:{envelopeJson:true,state:true}}}});
}
type EmailLink=NonNullable<Awaited<ReturnType<typeof invitation>>>;
async function recipient(tx:Prisma.TransactionClient,tenantId:string,link:EmailLink,date:Date){
 const delivery=link.deliveries?.[0];
 const binding=csvSelfDeliveryBinding(delivery?.envelopeJson)||csvGuardianDeliveryBinding(delivery?.envelopeJson);
 if(delivery&&["CANCELLED","EXPIRED"].includes(delivery.state))return null;
 if(binding)return issuedConsentDeliveryMailbox(tx,tenantId,link,null,delivery?.envelopeJson,date);
 const person=await tx.person.findFirst({where:{tenantId,id:link.responderPersonId,isActive:true},select:{email:true}});
 return normalizedConsentEmail(person?.email);
}
async function entry(tenantId:string,token:unknown,phase:"ISSUE"|"VERIFY"|"SESSION",deps:ConsentEmailDependencies){
 const hash=consentLinkTokenHash(token);
 if(!validId(tenantId)||!hash||!await deps.throttle({phase,tenantId,tokenHash:hash}))return null;
 return hash;
}
/** Account-free mailbox possession only. Never creates consent authority or a consent decision. */
export async function issueConsentEmailChallenge(tenantId:string,token:unknown,deps:ConsentEmailDependencies){
 if(deps.deliveryEnabled!==true)throw Error("Consent email unavailable");
 const tokenHash=await entry(tenantId,token,"ISSUE",deps);if(!tokenHash)throw Error("Consent email unavailable");
 const version=deps.activeSecretVersion,key=secret(deps,version);
 const prepared=await transaction(deps,async tx=>{
  const date=now(deps),link=await invitation(tx,tenantId,tokenHash,date);if(!link)throw Error("Consent email unavailable");
  await tx.$queryRaw`SELECT "id" FROM "PersonConsentInvitationLink" WHERE "tenantId"=${tenantId} AND "id"=${link.id} FOR UPDATE`;
  const latest=await tx.personConsentEmailChallenge.findFirst({where:{tenantId,invitationId:link.id},orderBy:{createdAt:"desc"},select:{createdAt:true}});
  if(latest&&date.getTime()-latest.createdAt.getTime()<60000)throw Error("Consent email request too soon");
  const email=await recipient(tx,tenantId,link,date);if(!email)throw Error("Consent email unavailable");
  const id=randomUUID(),recipientHash=consentRecipientHash(tenantId,email,key);
  const generated=createConsentEmailCode({tenantId,invitationId:link.id,challengeId:id,recipientHash},key);
  const expiresAt=new Date(Math.min(date.getTime()+600000,link.expiresAt.getTime()));
  if(expiresAt<=now(deps))throw Error("Consent email unavailable");
  await tx.personConsentEmailChallenge.updateMany({where:{tenantId,invitationId:link.id,invalidatedAt:null},data:{invalidatedAt:date}});
  await tx.personConsentEmailChallenge.create({data:{id,tenantId,invitationId:link.id,recipientHash,codeHash:generated.codeHash,secretVersion:version,createdAt:date,expiresAt}});
  return {id,email,code:generated.code,codeHash:generated.codeHash,expiresAt,recipientHash,invitationId:link.id,
   subjectPersonId:link.subjectPersonId,responderPersonId:link.responderPersonId,
   templateVersionId:link.templateVersionId,wordingHash:link.wordingHash};
 });
 try{
  // Fresh, bounded check after committing the code and before external handoff.
  // A superseded code, revoked link or changed responder must not reach delivery.
  const handoffUntil=await transaction(deps,async tx=>{
   const date=now(deps);
   const fresh=await tx.personConsentEmailChallenge.findFirst({
    where:{id:prepared.id,tenantId,invitationId:prepared.invitationId,recipientHash:prepared.recipientHash,
     codeHash:prepared.codeHash,secretVersion:version,deliveryState:"PENDING",attempts:0,invalidatedAt:null,verifiedAt:null,sessionHash:null,sessionExpiresAt:null,expiresAt:{gt:date},
     invitation:{tenantId,id:prepared.invitationId,tokenHash,revokedAt:null,expiresAt:{gt:date},
      subjectPersonId:prepared.subjectPersonId,responderPersonId:prepared.responderPersonId,
      templateVersionId:prepared.templateVersionId,wordingHash:prepared.wordingHash,
      template:{status:{in:["APPROVED","RETIRED"]}},responder:{tenantId,isActive:true}}},
    select:{expiresAt:true,invitation:{select:{expiresAt:true,responder:{select:{email:true}},deliveries:{take:1,select:{envelopeJson:true,state:true}}}}},
   });
   if(!fresh||fresh.expiresAt.getTime()!==prepared.expiresAt.getTime()||fresh.invitation.expiresAt<prepared.expiresAt)return null;
   const delivery=fresh.invitation.deliveries?.[0],binding=csvSelfDeliveryBinding(delivery?.envelopeJson)||csvGuardianDeliveryBinding(delivery?.envelopeJson);
   if(delivery&&["CANCELLED","EXPIRED"].includes(delivery.state))return null;
   const email=binding?await issuedConsentDeliveryMailbox(tx,tenantId,prepared,null,delivery?.envelopeJson,date):normalizedConsentEmail(fresh.invitation.responder.email);
   if(email!==prepared.email)return null;
   return Math.min(fresh.expiresAt.getTime(),fresh.invitation.expiresAt.getTime());
  });
  if(handoffUntil===null||now(deps).getTime()>=handoffUntil)throw Error("Consent email unavailable");
  await deps.deliver({recipient:prepared.email,code:prepared.code,expiresAt:prepared.expiresAt});
  const sent=await deps.db.$transaction(tx=>tx.personConsentEmailChallenge.updateMany({where:{id:prepared.id,tenantId,deliveryState:"PENDING",invalidatedAt:null},data:{deliveryState:"SENT"}}));
  if(sent.count!==1)throw Error("Consent email unavailable");
 }catch{
  await deps.db.$transaction(tx=>tx.personConsentEmailChallenge.updateMany({where:{id:prepared.id,tenantId,deliveryState:"PENDING",invalidatedAt:null},data:{deliveryState:"FAILED"}}));
  throw Error("Consent email unavailable");
 }
 return {challengeId:prepared.id,expiresAt:prepared.expiresAt};
}
export async function verifyConsentEmailChallenge(tenantId:string,token:unknown,challengeId:unknown,code:unknown,deps:ConsentEmailDependencies){
 const tokenHash=await entry(tenantId,token,"VERIFY",deps);if(!tokenHash||!validId(challengeId))return null;
 const verified=await transaction(deps,async tx=>{
  const date=now(deps),link=await invitation(tx,tenantId,tokenHash,date);if(!link)return null;
  await tx.$queryRaw`SELECT "id" FROM "PersonConsentInvitationLink" WHERE "tenantId"=${tenantId} AND "id"=${link.id} FOR UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "PersonConsentEmailChallenge" WHERE "tenantId"=${tenantId} AND "id"=${challengeId} FOR UPDATE`;
  const challenge=await tx.personConsentEmailChallenge.findFirst({where:{id:challengeId,tenantId,invitationId:link.id}});
  if(!challenge||challenge.invalidatedAt||challenge.verifiedAt||challenge.deliveryState!=="SENT"||challenge.attempts>=5||challenge.expiresAt<=date)return null;
  const key=secret(deps,challenge.secretVersion),email=await recipient(tx,tenantId,link,date);
  if(!email||consentRecipientHash(tenantId,email,key)!==challenge.recipientHash){
   await tx.personConsentEmailChallenge.update({where:{id:challenge.id},data:{invalidatedAt:date}});return null;
  }
  const checkedAt=now(deps);if(challenge.expiresAt<=checkedAt||link.expiresAt<=checkedAt)return null;
  const valid=matchesConsentEmailCode({tenantId,invitationId:link.id,challengeId:challenge.id,recipientHash:challenge.recipientHash},code,challenge.codeHash,key);
  if(!valid){
   // Commit this failed attempt: throwing here would roll back the attempt limit.
   await tx.personConsentEmailChallenge.update({where:{id:challenge.id},data:{attempts:challenge.attempts+1}});return null;
  }
  const sessionToken=createConsentMailboxSession(),sessionHash=consentLinkTokenHash(sessionToken)!;
  const expiresAt=new Date(Math.min(checkedAt.getTime()+900000,link.expiresAt.getTime()));
  await tx.personConsentEmailChallenge.update({where:{id:challenge.id},data:{attempts:challenge.attempts+1,verifiedAt:checkedAt,sessionHash,sessionExpiresAt:expiresAt}});
  return {sessionToken,expiresAt};
 });
 // The invitation/session may expire while committing the successful verification.
 // Never return an already expired bearer session; no new reads or handoff.
 return verified&&verified.expiresAt>now(deps)?verified:null;
}
/** Internal identity signal; callers must separately verify declaration, authority and review holds. */
export async function resolveConsentMailboxSession(tenantId:string,token:unknown,sessionToken:unknown,deps:ConsentEmailDependencies){
 const tokenHash=await entry(tenantId,token,"SESSION",deps),sessionHash=consentLinkTokenHash(sessionToken);
 if(!tokenHash||!sessionHash)return null;
 const identity=await deps.db.$transaction(tx=>readConsentMailboxSessionInTransaction(tx,tenantId,tokenHash,sessionHash,deps));
 // The transaction may finish at or after the deadline, even if its read was valid.
 return identity&&identity.expiresAt>now(deps)?identity:null;
}
export async function readConsentMailboxSessionInTransaction(tx:Prisma.TransactionClient,tenantId:string,tokenHash:string,sessionHash:string,deps:ConsentEmailDependencies){
 const date=now(deps),link=await invitation(tx,tenantId,tokenHash,date);if(!link)return null;
 const challenge=await tx.personConsentEmailChallenge.findFirst({where:{tenantId,invitationId:link.id,sessionHash,invalidatedAt:null,verifiedAt:{not:null},sessionExpiresAt:{gt:date},deliveryState:"SENT"}});
 if(!challenge||!(challenge.sessionExpiresAt instanceof Date)||!Number.isFinite(+challenge.sessionExpiresAt)||
  !(challenge.verifiedAt instanceof Date)||!Number.isFinite(+challenge.verifiedAt)||challenge.verifiedAt>date||
  !(link.expiresAt instanceof Date)||!Number.isFinite(+link.expiresAt))return null;
 const key=secret(deps,challenge.secretVersion),email=await recipient(tx,tenantId,link,date);
 if(!email||consentRecipientHash(tenantId,email,key)!==challenge.recipientHash)return null;
 // The current invitation can have an earlier deadline than the original session.
 const expiresAt=new Date(Math.min(+challenge.sessionExpiresAt,+link.expiresAt));
 if(expiresAt<=now(deps))return null;
 return {tenantId,invitationId:link.id,responderPersonId:link.responderPersonId,subjectPersonId:link.subjectPersonId,templateVersionId:link.templateVersionId,wordingHash:link.wordingHash,challengeId:challenge.id,mailboxVerifiedAt:challenge.verifiedAt,expiresAt};
}
