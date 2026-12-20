"use server";
import {randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {prisma} from "@/lib/db/prisma";
import {getActiveTenant} from "@/lib/tenants/active-tenant";
import {importAccess} from "@/lib/people/member-import-service";
import {createSessionConsentWriteDependencies} from "@/lib/consent/session-write-dependencies";
import {buildMemberDraft,templateFields,type MemberTemplateFields} from "@/lib/consent/member-template";

async function editor(){
 const tenant=await getActiveTenant();
 if(!tenant)return null;
 const manager=await importAccess();
 if(manager?.tenantId!==tenant.id&&!await createSessionConsentWriteDependencies(tenant.id).authorize("APPROVE_TEMPLATE"))return null;
 return {id:tenant.id,name:tenant.name};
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
 return {revision,fields:templateFields(tenant,media,policy),saved:media?.id===policy?.id&&!!media&&media.status==="DRAFT"&&policy?.status==="DRAFT",club:tenant.name};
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
   return {ok:true as const,revision:(await latest(tx,tenant.id)).revision};
  },{isolationLevel:"Serializable"});
 }catch{return {ok:false as const};}
}
