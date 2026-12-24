import {createHash} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {normalizedConsentEmail} from "./email-code-core";
import {readAuthorityPolicyWording,authorityPolicyHash} from "./authority-policy";
import {readCsvRouteInputs,issuedCsvGuardianMailbox,type CsvRouteReader} from "./csv-recipient-reader";
import {CSV_ROUTE_MARKER,isCsvRouteMarker,type CsvPlan} from "./csv-recipient-routing";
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
 return routes.flatMap(route=>{
  const accepted=isCsvRouteMarker(route.reason)?csv?.get(route.subjectPersonId)?.routes.find(r=>r.kind==="SELF"&&route.reason===CSV_ROUTE_MARKER+r.fingerprint):null;
  if(isCsvRouteMarker(route.reason)&&!accepted)return [];
  const subject=accepted?{...route.subject,email:accepted.email}:route.subject;
  if(!normalizedConsentEmail(subject.email)||selfRecipientContactFingerprint(subject)!==route.contactFingerprint)return [];
  const policy=readAuthorityPolicyWording(route.policy.wordingJson);
  return policy.allowSelfDeclarations&&authorityPolicyHash(policy)===route.policyWordingHash?[{...route,subject}]:[];
 });
}
export async function currentConsentSelfRoute(db:Pick<Prisma.TransactionClient,"consentSelfRecipientRoute">,tenantId:string,subjectPersonId:string,templateVersionId:string,wordingHash:string,now:Date){
 return (await readCurrentConsentSelfRoutes(db,tenantId,[subjectPersonId],templateVersionId,wordingHash,now))[0]??null;
}

/** A CSV delivery carries only its immutable route fingerprint after ciphertext
 * is erased. Never store the address or token in the delivery metadata. */
function deliveryBinding(envelope:unknown,field:"csvSelfRoute"|"csvGuardianRoute"):string|null{
 if(!envelope||typeof envelope!=="object"||Array.isArray(envelope))return null;
 const value=(envelope as Record<string,unknown>)[field];
 return isCsvRouteMarker(value)&&/^[a-f0-9]{64}$/.test(value.slice(CSV_ROUTE_MARKER.length))?value:null;
}
export const csvSelfDeliveryBinding=(envelope:unknown)=>deliveryBinding(envelope,"csvSelfRoute");
export const csvGuardianDeliveryBinding=(envelope:unknown)=>deliveryBinding(envelope,"csvGuardianRoute");
type DeliveryLink={subjectPersonId:string;responderPersonId:string;templateVersionId:string;wordingHash:string};
export async function currentConsentDeliveryRoute(db:Pick<Prisma.TransactionClient,"consentSelfRecipientRoute">,tenantId:string,link:DeliveryLink,canonical:string|null|undefined,now:Date){
 if(link.subjectPersonId!==link.responderPersonId)return {email:normalizedConsentEmail(canonical),binding:null};
 const route=await currentConsentSelfRoute(db,tenantId,link.subjectPersonId,link.templateVersionId,link.wordingHash,now);
 return {email:normalizedConsentEmail(route?.subject.email),binding:route&&isCsvRouteMarker(route.reason)?route.reason:null};
}
/** Public code verification for an already issued link. The route must still be
 * the exact accepted source; a fresh routing review deadline is not required
 * after handoff. Expiry and authority are enforced separately by the link. */
export async function issuedCsvSelfMailbox(db:Prisma.TransactionClient,tenantId:string,link:DeliveryLink,binding:string,now:Date){
 if(link.subjectPersonId!==link.responderPersonId||!isCsvRouteMarker(binding))return null;
 const [known,input]=await Promise.all([
  db.consentSelfRecipientRoute.findUnique({where:{tenantId_subjectPersonId:{tenantId,subjectPersonId:link.subjectPersonId}},select:{reason:true,revokedAt:true,templateVersionId:true,wordingHash:true,contactFingerprint:true}}),
  readCsvRouteInputs(db,tenantId,[link.subjectPersonId],now)
 ]);
 if(!known||known.revokedAt||known.reason!==binding||known.templateVersionId!==link.templateVersionId||known.wordingHash!==link.wordingHash)return null;
 const subject=input.profiles[0],route=input.plans.get(link.subjectPersonId)?.routes.find(r=>r.kind==="SELF"&&binding===CSV_ROUTE_MARKER+r.fingerprint);
 if(!subject||!route||selfRecipientContactFingerprint({...subject,email:route.email})!==known.contactFingerprint)return null;
 return route.email;
}

export async function issuedConsentDeliveryMailbox(db:Prisma.TransactionClient,tenantId:string,link:DeliveryLink,canonical:string|null|undefined,envelope:unknown,now:Date){
 const binding=csvSelfDeliveryBinding(envelope),guardian=csvGuardianDeliveryBinding(envelope);
 if(binding&&guardian)return null;
 if(guardian)return issuedCsvGuardianMailbox(db,tenantId,link.subjectPersonId,link.responderPersonId,guardian,now);
 return binding?issuedCsvSelfMailbox(db,tenantId,link,binding,now):normalizedConsentEmail(canonical);
}
