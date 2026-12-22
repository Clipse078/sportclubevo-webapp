"use server";
import {randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {prisma} from "@/lib/db/prisma";
import {getActiveTenant} from "@/lib/tenants/active-tenant";
import {importAccess} from "@/lib/people/member-import-service";
import {createSessionConsentWriteDependencies} from "@/lib/consent/session-write-dependencies";
import {buildMemberDraft,templateFields,type MemberTemplateFields} from "@/lib/consent/member-template";
import {isClubTeamPhotoProposal} from "@/lib/consent/team-photo-proposal";

async function editor(){
 const tenant=await getActiveTenant();
 if(!tenant)return null;
 const manager=await importAccess();
 if(manager?.tenantId!==tenant.id&&!await createSessionConsentWriteDependencies(tenant.id).authorize("APPROVE_TEMPLATE"))return null;
 return {id:tenant.id,name:tenant.name,key:tenant.key};
}
async function latest(db:Prisma.TransactionClient,tenantId:string){
 const select={id:true,wordingJson:true,wordingHash:true,status:true};
 const orderBy=[{createdAt:"desc" as const},{id:"desc" as const}];
 const [media,policy]=await Promise.all([
  db.personConsentTemplateVersion.findFirst({where:{tenantId,wordingJson:{path:["choiceMode"],equals:"CLUB_MEDIA"}},orderBy,select}),
  db.personConsentAuthorityPolicyVersion.findFirst({where:{tenantId},orderBy,select})
 ]);
 return {media,policy,revision:JSON.stringify([tenantId,media?.id,media?.wordingHash,media?.status,policy?.id,policy?.wordingHash,policy?.status])};
}
export async function readMemberTemplate(){
 const tenant=await editor();if(!tenant)return null;
 const {media,policy,revision}=await latest(prisma,tenant.id);
 const canApprove=Boolean(await createSessionConsentWriteDependencies(tenant.id).authorize("APPROVE_TEMPLATE"));
 return {canApprove,revision,fields:templateFields(tenant,media,policy),saved:media?.id===policy?.id&&!!media&&media.status==="DRAFT"&&policy?.status==="DRAFT",club:tenant.name,teamPhotoProposal:isClubTeamPhotoProposal(tenant.key)};
}
export async function saveMemberTemplate(revision:string,fields:MemberTemplateFields){
 try{
  const tenant=await editor();if(!tenant)return {ok:false as const};
  return await prisma.$transaction(async tx=>{
   const cur=await latest(tx,tenant.id);
   if(cur.revision!==revision)return {ok:false as const,stale:true};
   const id=randomUUID(),{media,policy,policyHash}=buildMemberDraft(tenant,id,fields,cur.policy?.wordingJson);
   if(cur.media?.wordingHash===media.wordingHash&&cur.policy?.wordingHash===policyHash&&cur.media.status==="DRAFT"&&cur.policy.status==="DRAFT")return {ok:true as const,revision};
   const data={id,tenantId:tenant.id,locale:"de-CH",status:"DRAFT"};
   await tx.personConsentTemplateVersion.create({data:{...data,wordingHash:media.wordingHash,wordingJson:JSON.parse(JSON.stringify(media.wording))}});
   await tx.personConsentAuthorityPolicyVersion.create({data:{...data,wordingHash:policyHash,wordingJson:JSON.parse(JSON.stringify(policy))}});
   const saved=await latest(tx,tenant.id);
   if(saved.media?.id!==id||saved.policy?.id!==id)throw Error("Draft changed");
   return {ok:true as const,revision:saved.revision};
  },{isolationLevel:"Serializable"});
 }catch{return {ok:false as const};}
}

// Approval is distinct from draft editing and never enables or schedules mail.
// A live pair must be retired through the release workflow before replacement.
export async function approveInitialMemberTemplate(revision:string,confirmed:boolean){
 if(confirmed!==true)return false;
 try{
  const tenant=await getActiveTenant();if(!tenant)return false;
  const tenantId=tenant.id,deps=createSessionConsentWriteDependencies(tenantId);
  const mediaActor=await deps.authorize("APPROVE_TEMPLATE"),authorityActor=await deps.authorize("APPROVE_AUTHORITY_POLICY");
  if(!mediaActor||mediaActor.tenantId!==tenantId||!authorityActor||authorityActor.tenantId!==tenantId||authorityActor.actorPersonId!==mediaActor.actorPersonId)return false;
  return await prisma.$transaction(async tx=>{
   const saved=await latest(tx,tenantId);
   const {media,policy}=saved;
   if(saved.revision!==revision||!media||!policy||media.id!==policy.id||media.status!=="DRAFT"||policy.status!=="DRAFT")return false;
   if(await tx.personConsentAuthorityPolicyVersion.count({where:{tenantId,status:"APPROVED"}})||
      await tx.personConsentTemplateVersion.count({where:{tenantId,status:"APPROVED",wordingJson:{path:["choiceMode"],equals:"CLUB_MEDIA"}}}))return false;
   const preview=templateFields(tenant,media,policy);
   const checked=buildMemberDraft(tenant,media.id,preview,policy.wordingJson);
   if(checked.media.wordingHash!==media.wordingHash||checked.policyHash!==policy.wordingHash)return false;
   const approvedByPersonId=mediaActor.actorPersonId;
   if(!await tx.person.findFirst({where:{id:approvedByPersonId,tenantId,isActive:true},select:{id:true}}))return false;
   const data={status:"APPROVED",approvedByPersonId,approvedAt:new Date()};
   const where={tenantId,id:media.id,status:"DRAFT",locale:"de-CH"};
   const a=await tx.personConsentTemplateVersion.updateMany({where:{...where,wordingHash:media.wordingHash},data});
   const b=await tx.personConsentAuthorityPolicyVersion.updateMany({where:{...where,wordingHash:policy.wordingHash},data});
   if(a.count!==1||b.count!==1)throw Error("Approval conflict");
   return true;
  },{isolationLevel:"Serializable"});
 }catch{return false;}
}
