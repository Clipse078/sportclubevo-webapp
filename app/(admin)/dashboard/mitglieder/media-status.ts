"use server";
import {prisma} from "@/lib/db/prisma";
import {getActiveTenant} from "@/lib/tenants/active-tenant";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import {readConsentAuthorityReviewHolds} from "@/lib/consent/authority-review-holds";
import {mediaAnswer} from "@/lib/consent/member-media-status";
import {verifyConsentTemplateVersion} from "@/lib/consent/template-version";

export async function membershipMediaDecision(personId:string):Promise<string|null>{
 if(typeof personId!=="string"||!personId.trim()||personId.length>180)return null;
 const tenant=await getActiveTenant();if(!tenant)return null;
 const tenantId=tenant.id;
 for(const key of [PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.CONSENT_MEDIA_VIEW]){
  if((await resolveRequestAnyPermission([key],tenantId)).kind!=="granted")return null;
 }
 return prisma.$transaction(async tx=>{
  if(!await tx.person.findFirst({where:{tenantId,id:personId,isActive:true},select:{id:true}}))return null;
  const versions=await tx.personConsentTemplateVersion.findMany({where:{tenantId,status:"APPROVED",wordingJson:{path:["choiceMode"],equals:"CLUB_MEDIA"}},take:2,select:{id:true,wordingHash:true,wordingJson:true}});
  if(versions.length!==1)return "Keine eindeutige freigegebene Vorlage";
  const v=versions[0];
  verifyConsentTemplateVersion({tenantId,versionId:v.id},{tenantId,versionId:v.id,wordingHash:v.wordingHash,wording:v.wordingJson});
  const holds=await readConsentAuthorityReviewHolds(tx,tenantId,[personId]);
  if(holds.get(personId)!==false)return "Prüfung erforderlich";
  const answer=await mediaAnswer(tx,tenantId,personId,{templateVersionId:v.id,wordingHash:v.wordingHash});
  return answer==="GRANTED"?"Zugestimmt":answer==="DENIED"?"Nicht zugestimmt":answer==="WITHDRAWN"?"Widerrufen":"Keine eindeutige Antwort";
 },{isolationLevel:"RepeatableRead"});
}
