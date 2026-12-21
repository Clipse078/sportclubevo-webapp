import {CLUB_IMAGE_CATEGORIES} from "./club-images";
import type {Prisma} from "@prisma/client";

export type MailState="NEW"|"SENT"|"CHECK"|"PENDING"|"ANSWERED";
type Delivery={state:string;sentAt:Date|null;firstAttemptAt:Date|null;providerMessageId:string|null;expiresAt:Date};
export function mailState(rows:Delivery[],answered:boolean,now:number):MailState{
 if(rows.some(r=>r.sentAt||r.state==="SENT"))return "SENT";
 if(answered)return "ANSWERED";
 if(rows.some(r=>r.state==="SENDING"||r.state==="PREPARED"&&r.expiresAt.getTime()>now))return "PENDING";
 if(rows.some(r=>r.firstAttemptAt||r.providerMessageId||!["EXPIRED","CANCELLED"].includes(r.state)))return "CHECK";
 return "NEW";
}

export async function initialMailStates(db:Pick<Prisma.TransactionClient,"consentInvitationDelivery"|"personConsentDecision">,tenantId:string,ids:string[]){
 const [items,answers]=await Promise.all([
  db.consentInvitationDelivery.findMany({where:{tenantId,invitation:{tenantId,subjectPersonId:{in:ids}}},
   select:{invitation:{select:{subjectPersonId:true}},state:true,sentAt:true,firstAttemptAt:true,providerMessageId:true,expiresAt:true}}),
  db.personConsentDecision.findMany({where:{category:{in:[...CLUB_IMAGE_CATEGORIES]},tenantId,personId:{in:ids}},select:{personId:true},distinct:["personId"]})
 ]);
 const answered=new Set(answers.map(a=>a.personId)),groups=new Map<string,Delivery[]>(),now=Date.now();
 for(const row of items){
  const id=row.invitation.subjectPersonId;
  const list=groups.get(id)??[];list.push(row);groups.set(id,list);
 }
 return new Map(ids.map(id=>[id,mailState(groups.get(id)??[],answered.has(id),now)] as const));
}
