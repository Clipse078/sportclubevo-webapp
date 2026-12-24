import {issuedConsentDeliveryMailbox} from "./self-recipient-routing";
import {reviewRecipients} from "./dispatch-review";
import {approveConsentInvitationCampaign} from "./campaign-approval";
import {initialMailStates} from "./initial-invitation-status";
import {CLUB_IMAGE_CATEGORIES} from "./club-images";
import {prisma} from "@/lib/db/prisma";
import {createEffectivePermissionResolver} from "@/lib/permissions/services/effective-permission-resolver";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import {consentCampaignRuntimePolicy} from "./campaign-runtime-policy";
import {readAuthorityPolicyWording,authorityPolicyHash} from "./authority-policy";
import {verifyConsentTemplateVersion} from "./template-version";
import {sendConsentInvitationDelivery,type ConsentOutboxDependencies} from "./invitation-outbox";
import {loadConsentCampaignQueue} from "./campaign-queue-review";
import {selectReviewedCampaignDeliveryItems} from "./campaign-queue-selection";
import {checkLiveConsentReminderDelivery} from "./provider-delivery-runtime";
import {deliverConsentInvitationWithSceMailer} from "./invitation-outbox-mailer";
import {assessConsentReminder} from "./reminder-eligibility";
import {reminderDue,onboardingReviewWindow,onboardingReadyRows} from "./dispatch-plan";
import {prepareConsentInvitationCampaign} from "./campaign-preparation";
import {randomUUID} from "node:crypto";
import {sendMail} from "../email/mailer";
import {weeklyReportDue,weeklyReportBindingMatches,type WeeklyReportOptions} from "./weekly-report-plan";

async function campaignRuntime(tenantId:string){
 const config=consentCampaignRuntimePolicy(process.env,tenantId);if(!config)throw Error("Campaign configuration unavailable");
 const [template,authority]=await Promise.all([
  prisma.personConsentTemplateVersion.findFirst({where:{tenantId,id:config.templateVersionId,wordingHash:config.templateWordingHash,status:"APPROVED"},select:{wordingJson:true,wordingHash:true}}),
  prisma.personConsentAuthorityPolicyVersion.findFirst({where:{tenantId,id:config.policyVersionId,wordingHash:config.policyWordingHash,status:"APPROVED"},select:{wordingJson:true}})
 ]);
 if(!template||!authority)throw Error("Campaign policy unavailable");
 const wording=readAuthorityPolicyWording(authority.wordingJson);
 if(!wording.privacyNotice||authorityPolicyHash(wording)!==config.policyWordingHash||verifyConsentTemplateVersion({tenantId,versionId:config.templateVersionId},{tenantId,versionId:config.templateVersionId,wording:template.wordingJson,wordingHash:template.wordingHash}).wording.choiceMode!=="CLUB_MEDIA")throw Error("Campaign policy unavailable");
 return config;
}

type Owner={tenantId:string;actor:string;operatorId:string};
type Job=Owner&{campaign:string;fingerprint:string;selection?:string[]};
type Options=Owner&{onboardingSince:Date|null;automaticReminders:boolean;onboarding:boolean;weekly:boolean;days:number[];reminders:boolean;lastReport:Date|null};
async function operator({tenantId,actor,operatorId}:Owner){
 const person=await prisma.person.findFirst({where:{tenantId,id:actor,isActive:true,user:{isActive:true}},select:{user:{select:{id:true,email:true}}}});
 if(!person?.user||person.user.id!==operatorId)throw Error("Inactive operator");
 const userId=person.user.id;
 const active=await prisma.tenantMembership.findFirst({where:{userId,tenantId,isActive:true,tenant:{status:"ACTIVE"}},select:{id:true}});
 if(!active)throw Error("Inactive membership");
 const {tenant,platform}=await createEffectivePermissionResolver(prisma,{requestScoped:true}).getEffectivePermissions({userId,tenantId});
 if(![PERMISSIONS.CONSENT_LINK_ISSUE,PERMISSIONS.PEOPLE_CONTACT_VIEW,PERMISSIONS.PEOPLE_VIEW].every(k=>tenant.includes(k)||platform.includes(k)))throw Error("Access changed");
 return person.user;
}
async function dependencies(owner:Owner){
 const user=await operator(owner),config=await campaignRuntime(owner.tenantId);
 if(config.mode!=="LIVE"||!config.deliveryEnabled)throw Error("Disabled");
 const brand=await prisma.tenant.findUniqueOrThrow({where:{id:owner.tenantId},select:{name:true,logoUrl:true}});
 const deps:ConsentOutboxDependencies={brand,db:prisma,now:()=>new Date(),authorize:async op=>op==="ISSUE_LINK"&&(await operator(owner)).id===user.id?{tenantId:owner.tenantId,actorPersonId:owner.actor}:null,
 encryptionKeyId:config.encryptionKeyId,encryptionKey:config.encryptionKey,deliveryEnabled:true,reminderPolicy:config.reminderPolicy,reminderDeliveryEnabled:config.reminderDeliveryEnabled,
 checkReminderDelivery:checkLiveConsentReminderDelivery,deliver:deliverConsentInvitationWithSceMailer};
 return {deps,config,user};
}
function membership(tenantId:string){
 const now=new Date();
 return {tenantId,isActive:true,personMemberships:{some:{tenantId,status:"ACTIVE" as const,startsAt:{lte:now},OR:[{endsAt:null},{endsAt:{gt:now}}]}}};
}
async function processGroup(job:Job){
 const {tenantId,campaign,fingerprint}=job,{deps,config}=await dependencies(job);
 if(job.selection?.length){
  const review=await reviewRecipients(tenantId,job.selection);
  if(!review||review.fingerprint!==fingerprint||review.templateVersionId!==config.templateVersionId||review.wordingHash!==config.templateWordingHash)throw Error("Review changed");
  const commands=review.rows.filter(r=>r.state==="READY").map(r=>{
   if(!r.email||!r.responder)throw Error("Contact missing");
   return {tenantId,campaignKey:campaign,subjectPersonId:r.subject.id,responderPersonId:r.responder.id,expectedEmail:r.email,origin:config.origin,from:config.from,templateVersionId:config.templateVersionId,wordingHash:config.templateWordingHash};
  });
  await prepareConsentInvitationCampaign(commands,deps,true);
  return approveAndRun(job,campaign);
 }
 const queue=await loadConsentCampaignQueue(tenantId,campaign,config,prisma,new Date());
 const remaining=selectReviewedCampaignDeliveryItems(queue.items);
 if(fingerprint!==queue.fingerprint||!remaining||remaining.some(r=>r.state!=="PREPARED"))throw Error("Review needed");
 for(const item of remaining){
  const link=await prisma.consentInvitationDelivery.findFirst({where:{tenantId,id:item.id,campaignKey:campaign,reviewedByPersonId:job.actor,invitation:{tenantId,subject:membership(tenantId)}},select:{id:true}});
  if(!link)throw Error("Group changed");
  const result=await sendConsentInvitationDelivery(tenantId,item.id,{...deps,reviewFingerprint:fingerprint});
  if(result.state!=="SENT")throw Error("Delivery needs review");
 }
}
async function approveAndRun(owner:Owner,campaign:string):Promise<void>{
 const {deps,config}=await dependencies(owner);
 const queue=await loadConsentCampaignQueue(owner.tenantId,campaign,config,prisma,new Date());
 await approveConsentInvitationCampaign({tenantId:owner.tenantId,campaignKey:campaign,expectedFingerprint:queue.fingerprint,requestKey:randomUUID()},config,{...deps,db:prisma});
 await processGroup({...owner,campaign,selection:[],fingerprint:queue.fingerprint});
}
async function followUp(setting:Options){
 const {tenantId,actor}=setting,{deps,config,user}=await dependencies(setting);
 const now=new Date();
 const open=await prisma.consentInvitationDelivery.findMany({where:{tenantId,state:"SENT",reminderOfInvitationId:null,sentAt:{not:null},invitation:{tenantId,subject:membership(tenantId),templateVersionId:config.templateVersionId,revokedAt:null}},
 select:{invitationId:true,sentAt:true,envelopeJson:true,invitation:{select:{subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true,responder:{select:{email:true}}}}}});
 const answered=new Set((await prisma.personConsentDecision.findMany({where:{category:{in:[...CLUB_IMAGE_CATEGORIES]},tenantId},select:{personId:true},distinct:["personId"]})).map(r=>r.personId));
 const pending=open.filter(r=>!answered.has(r.invitation.subjectPersonId));
 if(weeklyReportDue(setting,now.getTime())){
  const count=new Set(pending.map(r=>r.invitation.subjectPersonId)).size;
  const members=setting.onboarding?await prisma.person.findMany({where:membership(tenantId),select:{id:true}}):[];
  const states=await initialMailStates(prisma,tenantId,members.map(p=>p.id));
  const fresh=[...states.values()].filter(v=>v==="NEW").length;
  const text="Medienfreigaben · "+(setting.weekly?count+" offene Antworten. ":"")+(setting.onboarding?fresh+" aktive Mitglieder ohne bisherigen Versand. ":"")+"Bitte im Versandcenter prüfen.";
  // The report snapshot may have become stale while its counts were read.
  // Revalidate the operator and exact claimed settings before provider handoff.
  const currentUser=await operator(setting);
  if(currentUser.email!==user.email)throw Error("Report recipient changed");
  const [current]=await prisma.$queryRaw<WeeklyReportOptions[]>`SELECT "weekly","onboarding","lastReport" FROM "ConsentDispatchSetting" WHERE "tenantId"=${tenantId} AND "actor"=${actor} AND "operatorId"=${setting.operatorId}`;
  if(!current||!weeklyReportBindingMatches(setting,current,Date.now()))return;
  await sendMail({to:currentUser.email,from:config.from,subject:"Wochenbericht · Medienfreigaben",text,html:"<p>"+text+"</p>",idempotencyKey:"consent-week-"+tenantId+"-"+actor+"-"+now.toISOString().slice(0,10)});
  await prisma.$executeRaw`UPDATE "ConsentDispatchSetting" SET "lastReport"=NOW() WHERE "tenantId"=${tenantId} AND "actor"=${actor} AND "operatorId"=${setting.operatorId} AND "weekly"=${setting.weekly} AND "onboarding"=${setting.onboarding} AND "lastReport" IS NOT DISTINCT FROM ${setting.lastReport}`;
 }
 if(setting.onboarding&&setting.onboardingSince){
  const activeMembership=membership(tenantId);
  const entrants=await prisma.person.findMany({where:{...activeMembership,dateOfBirth:{not:null},personMemberships:{some:{...activeMembership.personMemberships.some,startsAt:{gte:setting.onboardingSince,lte:now}}}},select:{id:true},orderBy:{id:"asc"}});
  const states=await initialMailStates(prisma,tenantId,entrants.map(p=>p.id));
  const ids=onboardingReviewWindow(entrants.filter(p=>states.get(p.id)==="NEW").map(p=>p.id),now.getTime(),setting.onboardingSince.getTime());
  const review=ids.length?await reviewRecipients(tenantId,ids):null;
  if(review&&review.ready>0&&review.ready<=25&&review.templateVersionId===config.templateVersionId&&review.wordingHash===config.templateWordingHash){
   const campaignKey=randomUUID();
   await prepareConsentInvitationCampaign(onboardingReadyRows(review.rows).map(r=>{
    if(!r.email||!r.responder)throw Error("Invalid contact");
    return {tenantId,campaignKey,subjectPersonId:r.subject.id,responderPersonId:r.responder.id,expectedEmail:r.email,origin:config.origin,from:config.from,templateVersionId:config.templateVersionId,wordingHash:config.templateWordingHash};
   }),deps,true);
  }
 }
 if(!setting.reminders||!config.reminderPolicy||!config.reminderDeliveryEnabled)return;
 const due:Parameters<typeof prepareConsentInvitationCampaign>[0][number][]=[];
 const campaignKey=randomUUID();
 for(const row of pending){
  if(!row.sentAt||!reminderDue(row.sentAt.getTime(),now.getTime(),0,setting.days,false))continue;
  const test=await assessConsentReminder(tenantId,row.invitationId,config.reminderPolicy,prisma,now);
  if(!test.eligible||!reminderDue(row.sentAt.getTime(),now.getTime(),test.reminderCount??0,setting.days,false))continue;
  const email=await issuedConsentDeliveryMailbox(prisma,tenantId,row.invitation,row.invitation.responder.email,row.envelopeJson,now);
  if(!email)continue;
  due.push({tenantId,campaignKey,reminderOfInvitationId:row.invitationId,subjectPersonId:row.invitation.subjectPersonId,responderPersonId:row.invitation.responderPersonId,templateVersionId:config.templateVersionId,wordingHash:config.templateWordingHash,origin:config.origin,from:config.from,expectedEmail:email});
  if(due.length===25)break;
 }
 if(due.length){
  await prepareConsentInvitationCampaign(due,deps);
  if(setting.automaticReminders&&JSON.stringify(setting.days)==="[7,14,21]"){
   const [enabled]=await prisma.$queryRaw<{active:boolean}[]>`SELECT "automaticReminders" AND "reminders" AS active FROM "ConsentDispatchSetting" WHERE "tenantId"=${tenantId} AND "actor"=${actor} AND "operatorId"=${setting.operatorId}`;
   if(enabled?.active)await approveAndRun(setting,campaignKey);
  }
 }
}
export async function processDispatch(){
 if(process.env.VERCEL_ENV!=="production"||process.env.SCE_CONSENT_DISPATCH!=="enabled")return {enabled:false};
 const start=Date.now();let completed=0,held=0;
 await prisma.$executeRaw`UPDATE "ConsentDispatchJob" SET "state"='REVIEW' WHERE "state" IN ('RUNNING','QUEUED') AND "due"<NOW()-interval '30 minutes'`;
 while(Date.now()-start<42000){
  const [job]=await prisma.$queryRaw<Job[]>`UPDATE "ConsentDispatchJob" SET "state"='RUNNING' WHERE ("tenantId","campaign") IN (SELECT "tenantId","campaign" FROM "ConsentDispatchJob" WHERE "state"='QUEUED' AND "due"<=NOW() ORDER BY "due" LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`;
  if(!job)break;
  let status="DONE";
  try{await processGroup(job);completed++}catch{status="REVIEW";held++}
  await prisma.$executeRaw`UPDATE "ConsentDispatchJob" SET "state"=${status} WHERE "tenantId"=${job.tenantId} AND "campaign"=${job.campaign}`;
 }
 if(Date.now()-start<42000){
  const [setting]=await prisma.$queryRaw<Options[]>`UPDATE "ConsentDispatchSetting" SET "nextCheck"=NOW()+interval '1 hour' WHERE ("tenantId","actor") IN (SELECT "tenantId","actor" FROM "ConsentDispatchSetting" WHERE ("weekly" OR "onboarding" OR "reminders") AND "nextCheck"<=NOW() ORDER BY "nextCheck" LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`;
  if(setting)try{await followUp(setting)}catch{held++}
 }
 return {completed,held};
}
