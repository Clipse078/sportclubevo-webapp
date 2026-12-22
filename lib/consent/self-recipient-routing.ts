import {createHash} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {normalizedConsentEmail} from "./email-code-core";
import {readAuthorityPolicyWording,authorityPolicyHash} from "./authority-policy";
import {readCsvRouteInputs,currentCsvBinding,type CsvRouteReader} from "./csv-recipient-reader";
import {isCsvRouteMarker,type CsvPlan} from "./csv-recipient-routing";
export function selfRecipientContactFingerprint(person:{id:string;firstName:string;lastName:string;email:string|null;dateOfBirth?:Date|null}){
 return createHash("sha256").update(JSON.stringify(["sce-self-recipient-v1",person.id,person.firstName,person.lastName,person.dateOfBirth?.toISOString()??null,normalizedConsentEmail(person.email)])).digest("hex");
}
/** Routing only. Never creates declaration acceptance, authority evidence or a media decision. */
export async function readCurrentConsentSelfRoutes(db:Pick<Prisma.TransactionClient,"consentSelfRecipientRoute">,tenantId:string,subjectIds:readonly string[],templateVersionId:string,wordingHash:string,now:Date,plans?:ReadonlyMap<string,CsvPlan>){
 if(!subjectIds.length)return [];
 if(subjectIds.length>25||!Number.isFinite(+now))throw Error("Self recipient scope unavailable");
 const routes=await db.consentSelfRecipientRoute.findMany({where:{tenantId,subjectPersonId:{in:[...subjectIds]},templateVersionId,wordingHash,revokedAt:null,reviewedAt:{lte:now},validUntil:{gt:now},subject:{tenantId,isActive:true},reviewer:{tenantId,isActive:true},template:{status:"APPROVED"},policy:{status:"APPROVED"}},take:26,include:{subject:{select:{id:true,firstName:true,lastName:true,email:true,dateOfBirth:true}},policy:{select:{wordingJson:true}}}});
 if(routes.length>25)throw Error("Self recipient scope unavailable");
 const csvIds=routes.filter(route=>isCsvRouteMarker(route.reason)).map(route=>route.subjectPersonId);
 const csv=plans??(csvIds.length?(await readCsvRouteInputs(db as typeof db&CsvRouteReader,tenantId,csvIds,now)).plans:null);
 return routes.filter(route=>{
  if(isCsvRouteMarker(route.reason)&&!currentCsvBinding(csv?.get(route.subjectPersonId),route.reason,{...route.subject,displayName:null},"SELF"))return false;
  if(!normalizedConsentEmail(route.subject.email)||selfRecipientContactFingerprint(route.subject)!==route.contactFingerprint)return false;
  const policy=readAuthorityPolicyWording(route.policy.wordingJson);
  return policy.allowSelfDeclarations&&authorityPolicyHash(policy)===route.policyWordingHash;
 });
}
export async function currentConsentSelfRoute(db:Pick<Prisma.TransactionClient,"consentSelfRecipientRoute">,tenantId:string,subjectPersonId:string,templateVersionId:string,wordingHash:string,now:Date){
 return (await readCurrentConsentSelfRoutes(db,tenantId,[subjectPersonId],templateVersionId,wordingHash,now))[0]??null;
}
