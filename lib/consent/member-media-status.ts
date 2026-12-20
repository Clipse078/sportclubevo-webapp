import type {Prisma} from "@prisma/client";
import {CLUB_IMAGE_CATEGORIES} from "./club-images";

type Row={category:string;templateVersionId:string;wordingHash:string;decision:string;requestKey:string;authority:{actorPersonId:string}};
type Scope={templateVersionId:string;wordingHash:string;responderPersonId?:string};
export function uniformMediaAnswer(rows:Row[],scope:Scope){
 const first=rows[0];
 if(!first||rows.length!==CLUB_IMAGE_CATEGORIES.length||!CLUB_IMAGE_CATEGORIES.every(category=>rows.some(row=>row.category===category)))return null;
 if(rows.some(row=>row.templateVersionId!==scope.templateVersionId||row.wordingHash!==scope.wordingHash||
   row.authority.actorPersonId!==first.authority.actorPersonId||row.requestKey!==first.requestKey||row.decision!==first.decision))return null;
 if(scope.responderPersonId&&first.authority.actorPersonId!==scope.responderPersonId)return null;
 const d=first.decision;
 return d==="GRANTED"||d==="DENIED"||d==="WITHDRAWN"?d:null;
}
export async function mediaAnswer(db:Pick<Prisma.TransactionClient,"personConsentDecision">,tenantId:string,personId:string,scope:Scope){
 const rows=await db.personConsentDecision.findMany({
  where:{tenantId,personId,category:{in:[...CLUB_IMAGE_CATEGORIES]}},
  orderBy:[{category:"asc"},{sequence:"desc"}],distinct:["category"],
  select:{category:true,decision:true,requestKey:true,templateVersionId:true,wordingHash:true,authority:{select:{actorPersonId:true}}}
 });
 return uniformMediaAnswer(rows,scope);
}
