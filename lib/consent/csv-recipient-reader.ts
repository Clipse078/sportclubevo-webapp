import type {Prisma} from "@prisma/client";
import {CSV_SOURCE_FILTER,planCsvRecipient,csvRouteMatchesPerson,CSV_ROUTE_MARKER,isCsvRouteMarker,type CsvSource,type CsvPlan,type CsvRoute,type CsvProfile} from "./csv-recipient-routing";
import {validateCampaignSelection} from "./campaign-recipient-review";

export type CsvRouteReader=Pick<Prisma.TransactionClient,"person"|"personImportContactSnapshot">;
export async function readCsvRouteInputs(db:CsvRouteReader,tenantId:string,selection:readonly string[],now:Date,preloaded?:readonly (CsvProfile&{imageUrl:string|null})[]){
 const ids=validateCampaignSelection(selection);
 const [profiles,snapshots]=await Promise.all([
  preloaded??db.person.findMany({where:{tenantId,id:{in:ids},isActive:true},select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true,email:true,dateOfBirth:true,
   externalIdentities:{where:{tenantId,...CSV_SOURCE_FILTER},select:{source:true,externalPersonId:true}}}}),
  db.personImportContactSnapshot.findMany({where:{tenantId,personId:{in:ids},person:{tenantId},...CSV_SOURCE_FILTER},select:{personId:true,source:true,externalPersonId:true,sourceRecordKind:true,fingerprint:true,contactJson:true},take:ids.length*36+1})
 ]);
 const byPerson=new Map<string,CsvSource[]>();
 for(const row of snapshots){const list=byPerson.get(row.personId)??[];list.push(row);byPerson.set(row.personId,list);}
 const overflow=snapshots.length>ids.length*36;
 const plans=new Map<string,CsvPlan>(profiles.map(profile=>[profile.id,planCsvRecipient(tenantId,profile,byPerson.get(profile.id)??[],now,overflow)]));
 return {profiles,plans,byPerson,overflow};
}
export function currentCsvBinding(plan:CsvPlan|undefined,marker:unknown,responder:Pick<CsvProfile,"firstName"|"lastName"|"displayName"|"email">,kind:CsvRoute["kind"]){
 if(!isCsvRouteMarker(marker))return true;
 return !!plan?.routes.some(route=>route.kind===kind&&marker===CSV_ROUTE_MARKER+route.fingerprint&&csvRouteMatchesPerson(route,responder));
}
export async function assertCurrentCsvGuardianBinding(db:CsvRouteReader,tenantId:string,subjectId:string,responderId:string,marker:unknown,now:Date){
 if(!isCsvRouteMarker(marker))return;
 const [{plans},responder]=await Promise.all([
  readCsvRouteInputs(db,tenantId,[subjectId],now),
  db.person.findFirst({where:{tenantId,id:responderId,isActive:true},select:{firstName:true,lastName:true,displayName:true,email:true}})
 ]);
 if(!responder||!currentCsvBinding(plans.get(subjectId),marker,responder,"PARENT"))throw Error("CSV recipient binding changed");
}

/** Verification uses the same accepted parent contact, even after delivery.
 * No access is inferred from the link or the mailbox. */
export async function issuedCsvGuardianMailbox(db:Prisma.TransactionClient,tenantId:string,subjectId:string,responderId:string,marker:string,now:Date){
 if(subjectId===responderId||!isCsvRouteMarker(marker))return null;
 const [relationship,input]=await Promise.all([
  db.guardianRelationship.findFirst({where:{tenantId,childPersonId:subjectId,guardianPersonId:responderId,childPerson:{tenantId,isActive:true},guardianPerson:{tenantId,isActive:true}},select:{notes:true,guardianPerson:{select:{firstName:true,lastName:true,displayName:true,email:true}}}}),
  readCsvRouteInputs(db,tenantId,[subjectId],now)
 ]);
 if(!relationship||relationship.notes!==marker||!currentCsvBinding(input.plans.get(subjectId),marker,relationship.guardianPerson,"PARENT"))return null;
 return input.plans.get(subjectId)?.routes.find(r=>r.kind==="PARENT"&&marker===CSV_ROUTE_MARKER+r.fingerprint)?.email??null;
}
