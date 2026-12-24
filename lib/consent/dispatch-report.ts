import {CLUB_IMAGE_CATEGORIES} from "./club-images";
import type {Prisma} from "@prisma/client";
import {mailState} from "./initial-invitation-status";
import {currentDispatchMediaVersion,requiresDispatchVersionReview} from "./dispatch-version-status";

export async function dispatchReport(db:Prisma.TransactionClient,tenantId:string,ids:string[],today:string){
 const [deliveries,decisions,assignments,templates]=await Promise.all([
  db.consentInvitationDelivery.findMany({where:{tenantId,invitation:{tenantId,subjectPersonId:{in:ids}}},orderBy:{createdAt:"desc"},select:{providerCheckState:true,providerCheckReason:true,state:true,firstAttemptAt:true,expiresAt:true,providerMessageId:true,sentAt:true,createdAt:true,reminderOfInvitationId:true,campaignKey:true,invitation:{select:{subjectPersonId:true,templateVersionId:true}}}}),
  db.personConsentDecision.findMany({where:{category:{in:[...CLUB_IMAGE_CATEGORIES]},tenantId,personId:{in:ids}},orderBy:[{createdAt:"desc"},{sequence:"desc"}],select:{personId:true,createdAt:true,decision:true,templateVersionId:true,requestKey:true}}),
  db.personAssignment.findMany({where:{tenantId,personId:{in:ids},team:{tenantId}},select:{personId:true,status:true,team:{select:{id:true,name:true}},season:{select:{name:true,id:true,startDate:true,endDate:true}}}}),
  db.personConsentTemplateVersion.findMany({where:{tenantId,status:"APPROVED"},take:21,orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,wordingJson:true,wordingHash:true}})
 ]);
 const currentVersion=currentDispatchMediaVersion(tenantId,templates);
 function group<T>(rows:T[],key:(row:T)=>string){
  const m=new Map<string,T[]>();
  for(const row of rows){const id=key(row),list=m.get(id)??[];list.push(row);m.set(id,list);}
  return m;
 }
 const mails=group(deliveries,d=>d.invitation.subjectPersonId),answers=group(decisions,d=>d.personId),teams=group(assignments,d=>d.personId);
 const now=Date.now();
 return new Map(ids.map(id=>{
  const rows=mails.get(id)??[],history=answers.get(id)??[],latest=history[0];
  const seen=new Set<string>();
  const events=[...rows.map(row=>({at:(row.sentAt??row.createdAt).toISOString(),kind:row.reminderOfInvitationId?"Erinnerung":"Einladung",value:row.state,version:row.invitation.templateVersionId,key:row.campaignKey})),
   ...history.filter(h=>!seen.has(h.requestKey)&&seen.add(h.requestKey)).map(h=>({at:h.createdAt.toISOString(),kind:"Antwort",value:h.decision,version:h.templateVersionId,key:null}))].sort((a,b)=>b.at.localeCompare(a.at));
  const memberships=(teams.get(id)??[]).map(a=>({name:a.team?.name??"",id:a.team?.id??"",season:a.season?.name??"",seasonId:a.season?.id??"",current:a.status==="ACTIVE"&&(!a.season||(a.season.startDate.toISOString().slice(0,10)<=today&&a.season.endDate.toISOString().slice(0,10)>=today))}));
  return [id,{failure:rows[0]?.providerCheckState==="BLOCKED"||["UNCERTAIN","HELD","FAILED"].includes(rows[0]?.state??""),reason:rows[0]?.providerCheckReason??null,version:latest?.templateVersionId??null,currentVersion,mail:mailState(rows,!!latest,now),answer:latest?.decision??null,renewal:requiresDispatchVersionReview(currentVersion,latest?.templateVersionId??null),memberships,events}] as const;
 }));
}
export type DispatchData=Awaited<ReturnType<typeof dispatchReport>> extends Map<string,infer R>?R:never;
