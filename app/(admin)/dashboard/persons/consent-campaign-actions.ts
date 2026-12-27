"use server";
import type {Prisma} from "@prisma/client";
import {withDispatchAdminAuthority} from "@/lib/consent/dispatch-admin-transaction";
import {isConsentLiveEnvironment} from "@/lib/consent/live-runtime-policy";
import {loadConsentDispatchOperator} from "@/lib/consent/dispatch-operator-access";
import {readCsvRouteInputs} from "@/lib/consent/csv-recipient-reader";
import {reviewRecipients} from "@/lib/consent/dispatch-review";
import {dispatchMail,audienceIntro,swissExpiry} from "@/lib/consent/dispatch-mail";
import {consentPreviewPath,consentPreviewExample} from "@/lib/consent/preview-audience";

import {sendMail} from "@/lib/email/mailer";
import {revalidatePath} from "next/cache";
import {approveConsentInvitationCampaign} from "@/lib/consent/campaign-approval";
import {loadConsentCampaignRecovery} from "@/lib/consent/campaign-recovery";
import {issuedConsentDeliveryMailbox} from "@/lib/consent/self-recipient-routing";
import {checkLiveConsentReminderDelivery} from "@/lib/consent/provider-delivery-runtime";

import {reviewConsentSelfRecipient} from "@/lib/consent/self-recipient-review";
import {createHash} from "node:crypto";
import {isManualReminderRound,assessConsentReminder} from "@/lib/consent/reminder-eligibility";
import {readConsentReminderPreview} from "@/lib/consent/reminder-preview-reader";
import {cancelConsentInvitationCampaign} from "@/lib/consent/campaign-cancellation";
import {consentCampaignRuntimePolicy,requireConsentCampaignRecipientScope} from "@/lib/consent/campaign-runtime-policy";
import {loadConsentCampaignQueue,validateConsentCampaignKey} from "@/lib/consent/campaign-queue-review";
import {selectReviewedCampaignDeliveryItems} from "@/lib/consent/campaign-queue-selection";
import {prepareConsentInvitationCampaign} from "@/lib/consent/campaign-preparation";
import {sendConsentInvitationDelivery} from "@/lib/consent/invitation-outbox";
import {deliverConsentInvitationWithSceMailer} from "@/lib/consent/invitation-outbox-mailer";
import {authorityPolicyHash,readAuthorityPolicyWording} from "@/lib/consent/authority-policy";

import {getActiveTenantId} from "@/lib/tenants/active-tenant";
import {prisma} from "@/lib/db/prisma";
import {createSessionConsentWriteDependencies} from "@/lib/consent/session-write-dependencies";
import {canReviewConsentCampaign as reviewAccess,campaignConsentDependencies} from "@/lib/consent/campaign-review-access";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
import {consentSelfRouteKeys} from "@/lib/consent/access-policy";
import {verifyConsentTemplateVersion} from "@/lib/consent/template-version";

import {readCurrentClubcornerContactCoverage,type CurrentContactCoverage} from "@/lib/clubcorner/current-contact-coverage";
import {validateCampaignSelection} from "@/lib/consent/campaign-recipient-review";
export async function canReviewConsentCampaign(){
 const tenantId=await getActiveTenantId();return tenantId?reviewAccess(tenantId):false;
}
export async function reviewConsentCampaignRecipients(selection:unknown,includeCurrentContacts=false){
 try{
 const ids=validateCampaignSelection(selection),tenantId=await getActiveTenantId();
 if(!tenantId)return {ok:false as const};
 const deps=campaignConsentDependencies(tenantId),actor=await deps.authorize("ISSUE_LINK");
 if(!actor)return {ok:false as const};
 const review=await reviewRecipients(tenantId,ids);
 if(!review)return {ok:false as const,reason:"POLICY_SELECTION_REQUIRED" as const};
 const canReviewSelf=!!await createSessionConsentWriteDependencies(tenantId,consentSelfRouteKeys).authorize("VERIFY_AUTHORITY");
 // Optional read-only comparison; it cannot expand READY or change the
 // preparation fingerprint. A missing migration/source proof stays unavailable.
 const contactCoverage:CurrentContactCoverage|undefined=includeCurrentContacts===true?
  await readCurrentClubcornerContactCoverage(prisma,tenantId,ids,review.rows.flatMap(row=>row.state==="READY"&&row.email?[{subjectPersonId:row.subject.id,email:row.email}]:[])).catch(()=>({state:"UNAVAILABLE" as const})):undefined;
 const current=await deps.authorize("ISSUE_LINK");if(current?.actorPersonId!==actor.actorPersonId||current.tenantId!==tenantId)return {ok:false as const};
 return {ok:true as const,review,canReviewSelf,contactCoverage,checkedAt:new Date().toISOString()};
 }catch{return {ok:false as const};}
}


export async function reviewConsentCampaignSelfContact(input:{personId:string;templateVersionId:string;wordingHash:string;reason:string;confirmed:boolean;revoke?:boolean}){
 try{
  const tenantId=await getActiveTenantId();if(!tenantId)return {ok:false as const};
  return {ok:true as const,...await reviewConsentSelfRecipient({...input,tenantId},{...createSessionConsentWriteDependencies(tenantId,consentSelfRouteKeys),now:()=>new Date()})};
 }catch{return {ok:false as const};}
}
async function campaignRuntime(tenantId:string,db:Prisma.TransactionClient=prisma){
 const config=consentCampaignRuntimePolicy(process.env,tenantId);if(!config)throw Error("Campaign configuration unavailable");
 const [template,authority]=await Promise.all([
  db.personConsentTemplateVersion.findFirst({where:{tenantId,id:config.templateVersionId,wordingHash:config.templateWordingHash,status:"APPROVED"},select:{wordingJson:true,wordingHash:true}}),
  db.personConsentAuthorityPolicyVersion.findFirst({where:{tenantId,id:config.policyVersionId,wordingHash:config.policyWordingHash,status:"APPROVED"},select:{wordingJson:true}})
 ]);
 if(!template||!authority)throw Error("Campaign policy unavailable");
 const wording=readAuthorityPolicyWording(authority.wordingJson);
 if(!wording.privacyNotice||authorityPolicyHash(wording)!==config.policyWordingHash||verifyConsentTemplateVersion({tenantId,versionId:config.templateVersionId},{tenantId,versionId:config.templateVersionId,wording:template.wordingJson,wordingHash:template.wordingHash}).wording.choiceMode!=="CLUB_MEDIA")throw Error("Campaign policy unavailable");
 return config;
}
async function campaignAccess(){
 const tenantId=await getActiveTenantId();if(!tenantId)throw Error("Campaign access denied");
 const deps=campaignConsentDependencies(tenantId),actor=await deps.authorize("ISSUE_LINK");if(!actor)throw Error("Campaign access denied");
 const brand=await prisma.tenant.findUniqueOrThrow({where:{id:tenantId},select:{name:true,logoUrl:true}});
 return {tenantId,actor,deps,brand};
}
async function sameCampaignActor(access:Awaited<ReturnType<typeof campaignAccess>>){
 const current=await access.deps.authorize("ISSUE_LINK");
 return current?.tenantId===access.tenantId&&current.actorPersonId===access.actor.actorPersonId;
}
function outboxDependencies(access:Awaited<ReturnType<typeof campaignAccess>>,config:NonNullable<ReturnType<typeof consentCampaignRuntimePolicy>>,reviewFingerprint?:string){
 return {...access.deps,brand:access.brand,db:prisma,now:()=>new Date(),encryptionKeyId:config.encryptionKeyId,encryptionKey:config.encryptionKey,deliveryEnabled:config.deliveryEnabled,reviewFingerprint,reminderPolicy:config.reminderPolicy,reminderDeliveryEnabled:config.reminderDeliveryEnabled,checkReminderDelivery:config.mode==="SYNTHETIC"?async()=>({status:"UNKNOWN" as const,reason:"SYNTHETIC_DELIVERY_DISABLED"}):checkLiveConsentReminderDelivery,deliver:config.mode==="SYNTHETIC"?async()=>{throw Error("Synthetic campaign delivery disabled");}:deliverConsentInvitationWithSceMailer};
}
async function firstInvitationScope(tenantId:string,selection:unknown,db:Prisma.TransactionClient=prisma){
 const ids=validateCampaignSelection(selection),now=new Date();
 const [active,csv]=await Promise.all([
  db.person.findMany({where:{tenantId,id:{in:ids},isActive:true,personMemberships:{some:{tenantId,status:"ACTIVE",startsAt:{lte:now},OR:[{endsAt:null},{endsAt:{gt:now}}]}}},select:{id:true}}),
  readCsvRouteInputs(db,tenantId,ids,now)
 ]);
 const members=new Set(active.map(p=>p.id));
 return ids.every(id=>members.has(id)||csv.plans.get(id)?.scope);
}
export async function prepareConsentCampaign(input:{firstOnly?:boolean;campaignKey:string;selection:unknown;expectedFingerprint:string}){
 try{
 if(isManualReminderRound(input.campaignKey))return {ok:false as const};
 const campaignKey=validateConsentCampaignKey(input.campaignKey),access=await campaignAccess(),config=await campaignRuntime(access.tenantId);
 if(input.firstOnly===true&&!await firstInvitationScope(access.tenantId,input.selection))return {ok:false as const};
 const result=await reviewConsentCampaignRecipients(input.selection);
 if(!result.ok||result.review.fingerprint!==input.expectedFingerprint||result.review.templateVersionId!==config.templateVersionId||result.review.wordingHash!==config.templateWordingHash||result.review.ready<1||result.review.ready>25)return {ok:false as const};
 requireConsentCampaignRecipientScope(config,result.review.rows.filter(row=>row.state==="READY").map(row=>row.email??""));
 const deps=outboxDependencies(access,config);
 await prepareConsentInvitationCampaign(result.review.rows.filter(row=>row.state==="READY").map(row=>{
  if(!row.responder||!row.email)throw Error("Campaign contact unavailable");
  return {tenantId:access.tenantId,campaignKey,subjectPersonId:row.subject.id,responderPersonId:row.responder.id,templateVersionId:config.templateVersionId,wordingHash:config.templateWordingHash,origin:config.origin,from:config.from,expectedEmail:row.email};
 }),deps,input.firstOnly===true);
 if(input.firstOnly===true)revalidatePath("/dashboard/mitglieder");
 return readConsentCampaignQueue(campaignKey);
 }catch{return {ok:false as const};}
}
export async function readConsentCampaignQueue(campaignKey:string){
 try{
 validateConsentCampaignKey(campaignKey);const access=await campaignAccess();
 try{
  const config=await campaignRuntime(access.tenantId);
  const queue=await loadConsentCampaignQueue(access.tenantId,campaignKey,config,prisma,new Date());
  const auditActor=await campaignConsentDependencies(access.tenantId,[P.CONSENT_AUDIT_VIEW]).authorize("ISSUE_LINK");
  const canReadAudit=auditActor?.actorPersonId===access.actor.actorPersonId&&auditActor.tenantId===access.tenantId;
  if(!await sameCampaignActor(access))return {ok:false as const};
  return {ok:true as const,campaignKey,queue,recoveryOnly:false,canReadAudit,sendingEnabled:config.deliveryEnabled&&(!queue.items.some(item=>item.isReminder)||config.reminderDeliveryEnabled)};
 }catch{
  if(!await sameCampaignActor(access))return {ok:false as const};
  const queue=await loadConsentCampaignRecovery(access.tenantId,campaignKey,prisma);
  const auditActor=await campaignConsentDependencies(access.tenantId,[P.CONSENT_AUDIT_VIEW]).authorize("ISSUE_LINK");
  const canReadAudit=auditActor?.actorPersonId===access.actor.actorPersonId&&auditActor.tenantId===access.tenantId;
  if(!await sameCampaignActor(access))return {ok:false as const};
  return {ok:true as const,campaignKey,queue,recoveryOnly:true,canReadAudit,sendingEnabled:false};
 }
 }catch{return {ok:false as const};}
}
export async function approveConsentCampaign(input:{campaignKey:string;expectedFingerprint:string;confirmed:boolean;requestKey:string}){
 try{
 if(input.confirmed!==true)return {ok:false as const};
 const access=await campaignAccess(),config=await campaignRuntime(access.tenantId);
 await approveConsentInvitationCampaign({...input,tenantId:access.tenantId},config,{...access.deps,db:prisma,now:()=>new Date()});
 return readConsentCampaignQueue(input.campaignKey);
 }catch{return {ok:false as const};}
}
export async function sendConsentCampaignBatch(input:{campaignKey:string;expectedFingerprint:string}){
 try{
 const campaignKey=validateConsentCampaignKey(input.campaignKey),access=await campaignAccess(),config=await campaignRuntime(access.tenantId);
 if(!config.deliveryEnabled)return {ok:false as const};
 const queue=await loadConsentCampaignQueue(access.tenantId,campaignKey,config,prisma,new Date());
 if(queue.fingerprint!==input.expectedFingerprint)return {ok:false as const};
 const reviewed=selectReviewedCampaignDeliveryItems(queue.items);
 if(!reviewed)return {ok:false as const};
 const selected=reviewed.slice(0,5);
 const results=[];
 for(const item of selected)results.push(await sendConsentInvitationDelivery(access.tenantId,item.id,outboxDependencies(access,config,queue.fingerprint)));
 const refreshed=await readConsentCampaignQueue(campaignKey);
 if(!refreshed.ok)return {ok:false as const};
 return {...refreshed,processed:results.length};
 }catch{return {ok:false as const};}
}

export async function listConsentCampaigns(){
 try{
 const access=await campaignAccess();
 const rows=await prisma.consentInvitationDelivery.findMany({where:{tenantId:access.tenantId,campaignKey:{not:null}},orderBy:[{createdAt:"desc"},{id:"desc"}],take:100,select:{campaignKey:true,createdAt:true}});
 if(!await sameCampaignActor(access))return {ok:false as const};
 const seen=new Set<string>();
 return {ok:true as const,items:rows.filter(row=>row.campaignKey&&!seen.has(row.campaignKey)&&!!seen.add(row.campaignKey)).slice(0,20).map(row=>({campaignKey:row.campaignKey!,createdAt:row.createdAt.toISOString()}))};
 }catch{return {ok:false as const};}
}

export async function readConsentCampaignAudit(campaignKey:string){
 try{
  validateConsentCampaignKey(campaignKey);const tenantId=await getActiveTenantId();if(!tenantId)return {ok:false as const};
  const deps=campaignConsentDependencies(tenantId,[P.CONSENT_AUDIT_VIEW]),actor=await deps.authorize("ISSUE_LINK");if(!actor)return {ok:false as const};
  const rows=await prisma.consentCampaignAuditEvent.findMany({where:{tenantId,campaignKey},orderBy:[{createdAt:"desc"},{id:"desc"}],take:50,select:{id:true,kind:true,createdAt:true,validUntil:true,deliveryCount:true,actor:{select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true}}}});
  const current=await deps.authorize("ISSUE_LINK");if(current?.tenantId!==tenantId||current.actorPersonId!==actor.actorPersonId)return {ok:false as const};
  return {ok:true as const,items:rows.map(row=>({id:row.id,kind:row.kind,createdAt:row.createdAt.toISOString(),validUntil:row.validUntil?.toISOString()??null,deliveryCount:row.deliveryCount,actor:{id:row.actor.id,name:row.actor.displayName?.trim()||[row.actor.firstName,row.actor.lastName].join(" "),imageUrl:row.actor.imageUrl}}))};
 }catch{return {ok:false as const};}
}

export async function cancelConsentCampaign(input:{campaignKey:string;expectedFingerprint:string;confirmed:boolean}){
 try{
 if(input.confirmed!==true)return {ok:false as const};
 const access=await campaignAccess();
 const result=await cancelConsentInvitationCampaign({tenantId:access.tenantId,campaignKey:input.campaignKey,expectedFingerprint:input.expectedFingerprint},{...access.deps,db:prisma,now:()=>new Date()});
 return {ok:true as const,cancelled:result.cancelled};
 }catch{return {ok:false as const};}
}

export async function previewConsentCampaignReminders(campaignKey:string,ownRoundKey?:string){
 try{
 const access=await campaignAccess();
 const now=new Date(),base=await readConsentReminderPreview(access.tenantId,campaignKey,prisma,now);
 const config=consentCampaignRuntimePolicy(process.env,access.tenantId);
 const ownRows=ownRoundKey?await prisma.consentInvitationDelivery.findMany({where:{tenantId:access.tenantId,campaignKey:validateConsentCampaignKey(ownRoundKey)},take:26,select:{id:true,reminderOfInvitationId:true}}):[];
 if(ownRows.length>25)throw Error("Reminder round unavailable");
 const rows=await Promise.all(base.rows.map(async row=>{
  const history=row.status==="CANDIDATE"&&config?.reminderPolicy?await assessConsentReminder(access.tenantId,row.invitationId,config.reminderPolicy,prisma,now,ownRows.find(own=>own.reminderOfInvitationId===row.invitationId)?.id,ownRoundKey):null;
  return {...row,status:row.status==="CANDIDATE"&&(!history||!history.eligible)?"HELD" as const:row.status,reason:row.status==="CANDIDATE"?(history?.reason??"REMINDER_SETUP"):row.reason,reminderCount:history?history.reminderCount:null,lastReminderAt:history?.lastReminderAt??null,nextEligibleAt:history?.nextEligibleAt??null};
 }));
 const fingerprint=createHash("sha256").update(JSON.stringify([base.fingerprint,isManualReminderRound(ownRoundKey)?ownRoundKey:null,rows.map(row=>[row.deliveryId,row.status,row.reason,row.reminderCount,row.lastReminderAt,row.nextEligibleAt])])).digest("hex");
 const preview={...base,fingerprint,rows,counts:{candidates:rows.filter(row=>row.status==="CANDIDATE").length,answered:rows.filter(row=>row.status==="ANSWERED").length,held:rows.filter(row=>row.status==="HELD").length}};
 if(!await sameCampaignActor(access))return {ok:false as const};
 return {ok:true as const,preview,preparationEnabled:!!config?.reminderPolicy};
 }catch{return {ok:false as const};}
}

export async function prepareConsentReminderRound(input:{sourceCampaignKey:string;roundKey:string;manual?:boolean;deliveryIds:unknown;expectedFingerprint:string}){
 try{
 const access=await campaignAccess(),config=await campaignRuntime(access.tenantId),roundKey=validateConsentCampaignKey(input.roundKey),ids=validateCampaignSelection(input.deliveryIds);
 if(!config.reminderPolicy||isManualReminderRound(roundKey)!==(input.manual===true))return {ok:false as const};
 const current=await previewConsentCampaignReminders(input.sourceCampaignKey,roundKey);
 if(!current.ok||current.preview.fingerprint!==input.expectedFingerprint)return {ok:false as const};
 const selected=current.preview.rows.filter(row=>ids.includes(row.deliveryId));
 if(selected.length!==ids.length||selected.some(row=>row.status!=="CANDIDATE"||row.templateVersionId!==config.templateVersionId||row.wordingHash!==config.templateWordingHash))return {ok:false as const};
 requireConsentCampaignRecipientScope(config,selected.map(row=>row.email??""));
 await prepareConsentInvitationCampaign(selected.map(row=>({tenantId:access.tenantId,campaignKey:roundKey,reminderOfInvitationId:row.invitationId,subjectPersonId:row.subjectPersonId,responderPersonId:row.responderPersonId,templateVersionId:config.templateVersionId,wordingHash:config.templateWordingHash,origin:config.origin,from:config.from,expectedEmail:row.email??""})),outboxDependencies(access,config));
 return readConsentCampaignQueue(roundKey);
 }catch{return {ok:false as const};}
}

export async function queueDispatch(key:string,fingerprint:string,due:number,confirmed:boolean){
 try{
  if(confirmed!==true||process.env.SCE_CONSENT_DISPATCH!=="enabled"||!isConsentLiveEnvironment(process.env)||!Number.isSafeInteger(due)||due>Date.now()+900000||due<Date.now()-300000)return false;
  const access=await campaignAccess(),{tenantId,actor}=access,campaign=validateConsentCampaignKey(key);
  const operatorId=await dispatchOperator(tenantId,actor.actorPersonId);
  return await withDispatchAdminAuthority(access.deps,actor,operatorId,async tx=>{
   const config=await campaignRuntime(tenantId,tx);
   if(config.mode!=="LIVE"||!config.deliveryEnabled)return false;
   const queue=await loadConsentCampaignQueue(tenantId,campaign,config,tx,new Date());
   const pending=selectReviewedCampaignDeliveryItems(queue.items);
   if(!pending?.length||queue.fingerprint!==fingerprint||pending.some(row=>row.state!=="PREPARED"))return false;
   const binding=await tx.consentCampaignAuditEvent.findFirst({where:{tenantId,campaignKey:campaign,actorPersonId:actor.actorPersonId,kind:"APPROVED",queueFingerprint:fingerprint,validUntil:{gt:new Date(Math.max(Date.now(),due))}}});
   if(!binding)return false;
   return (await tx.$executeRaw`INSERT INTO "ConsentDispatchJob" ("tenantId","actor","operatorId","campaign","fingerprint","due") VALUES (${tenantId},${actor.actorPersonId},${operatorId},${campaign},${fingerprint},${new Date(due)}) ON CONFLICT DO NOTHING`)===1;
  });
 }catch{return false}
}
export async function saveDispatchOptions(days:number[],weekly:boolean,reminders:boolean,onboarding:boolean,automaticReminders=false){
 try{
  if(!isConsentLiveEnvironment(process.env)||process.env.SCE_CONSENT_DISPATCH!=="enabled"||typeof automaticReminders!=="boolean"||automaticReminders&&(!reminders||JSON.stringify(days)!=="[7,14,21]")||typeof onboarding!=="boolean"||typeof weekly!=="boolean"||typeof reminders!=="boolean"||!Array.isArray(days)||!days.length||days.length>5||days.some((n,i)=>!Number.isSafeInteger(n)||n<1||n>365||i>0&&days[i-1]>=n))return false;
  const access=await campaignAccess(),{tenantId,actor}=access;
  const operatorId=await dispatchOperator(tenantId,actor.actorPersonId);
  return await withDispatchAdminAuthority(access.deps,actor,operatorId,async tx=>{
   const config=await campaignRuntime(tenantId,tx);
   if(config.mode!=="LIVE"||!config.deliveryEnabled)return false;
   // A relinked person may not inherit the previous account's onboarding
   // start, report history or automation settings.
   const updated=await tx.$executeRaw`INSERT INTO "ConsentDispatchSetting" ("tenantId","actor","operatorId","onboardingSince","automaticReminders","onboarding","days","weekly","reminders") VALUES (${tenantId},${actor.actorPersonId},${operatorId},CASE WHEN ${onboarding} THEN NOW() END,${automaticReminders},${onboarding},${days}::int[],${weekly},${reminders}) ON CONFLICT ("tenantId","actor") DO UPDATE SET "onboardingSince"=CASE WHEN EXCLUDED."onboarding" THEN COALESCE("ConsentDispatchSetting"."onboardingSince",NOW()) END,"automaticReminders"=EXCLUDED."automaticReminders","onboarding"=EXCLUDED."onboarding","days"=EXCLUDED."days","weekly"=EXCLUDED."weekly","reminders"=EXCLUDED."reminders","nextCheck"=NOW() WHERE "ConsentDispatchSetting"."operatorId"=EXCLUDED."operatorId"`;
   return updated===1;
  });
 }catch{return false}
}

export async function testDispatch(audience:"Mitglied"|"Eltern"="Eltern"){
 if(audience!=="Mitglied"&&audience!=="Eltern")return false;
 try{
  if(!isConsentLiveEnvironment(process.env))return false;
  const access=await campaignAccess(),{tenantId,actor,brand}=access;
  const person=await prisma.person.findFirst({where:{tenantId,id:actor.actorPersonId,isActive:true,user:{isActive:true}},select:{user:{select:{email:true}}}});
  if(!person?.user)return false;
  const versions=await prisma.personConsentTemplateVersion.findMany({where:{tenantId,status:"APPROVED"},select:{id:true,wordingJson:true,wordingHash:true}});
  const approved=versions.map(v=>verifyConsentTemplateVersion({tenantId,versionId:v.id},{tenantId,versionId:v.id,wording:v.wordingJson,wordingHash:v.wordingHash}).wording).filter(w=>w.choiceMode==="CLUB_MEDIA");
  const copy=approved.length===1&&approved[0].invitation||{subject:"Medienfreigabe · "+brand.name,body:"Guten Tag\n\nBitte teilen Sie uns mit, ob wir Bilder und Videos von Ihnen oder Ihrem Kind auf unserer Website, in sozialen Medien und in gedruckten Vereinspublikationen verwenden dürfen.\n\nBeispieltext · Keine freigegebene E-Mail-Vorlage verfügbar. Es werden keine Antworten gespeichert."};
  const host=(await (await import("next/headers")).headers()).get("host")?.toLowerCase();
  if(!host||!/^[a-z0-9.-]+$/i.test(host))return false;
  const tenant=await prisma.tenant.findUniqueOrThrow({where:{id:tenantId},select:{key:true}});
  const key=tenant.key.toLowerCase();
  if(![key,key.replaceAll("-","")].some(slug=>host===slug+".sportclubevo.com"))return false;
  const origin="https://"+host;
  const url=origin+consentPreviewPath(audience);
  const mail={subject:copy.subject,text:audienceIntro(copy.body,"Alex",audience==="Mitglied")+"\n\n"+url+"\n\nNur zur Vorschau · Keine Speicherung. Beispiel für die Gültigkeit einer Einladung bis "+swissExpiry(new Date(Date.now()+7*86400000))+"."};
  const current=await prisma.person.findFirst({where:{tenantId,id:actor.actorPersonId,isActive:true,user:{isActive:true}},select:{user:{select:{email:true}}}});
  if(current?.user?.email!==person.user.email||!await sameCampaignActor(access))return false;
  await sendMail({clubLabel:brand.name,from:process.env.EMAIL_FROM??"",to:person.user.email,subject:"[TEST · "+audience+"] "+mail.subject,text:mail.text,html:dispatchMail(brand.name,brand.logoUrl,origin,mail.text,url,consentPreviewExample(audience).subjectName,true),idempotencyKey:"consent-test-"+audience+"-"+actor.actorPersonId+"-"+Math.floor(Date.now()/60000)});
  return true;
 }catch{return false}
}

export async function dispatchSettings(){
 try{
  if(!isConsentLiveEnvironment(process.env)||process.env.SCE_CONSENT_DISPATCH!=="enabled")return null;
  const access=await campaignAccess(),{tenantId,actor}=access,config=await campaignRuntime(tenantId);
  if(config.mode!=="LIVE"||!config.deliveryEnabled)return null;
  const operatorId=await dispatchOperator(tenantId,actor.actorPersonId);
  const [o]=await prisma.$queryRaw<{automaticReminders:boolean;onboarding:boolean;days:number[];weekly:boolean;reminders:boolean}[]>`SELECT "automaticReminders","onboarding","days","weekly","reminders" FROM "ConsentDispatchSetting" WHERE "tenantId"=${tenantId} AND "actor"=${actor.actorPersonId} AND "operatorId"=${operatorId}`;
  if(!await sameCampaignActor(access)||!await loadConsentDispatchOperator(prisma,{tenantId,actor:actor.actorPersonId,operatorId}))return null;
  return {enabled:true,...(o??{days:[7,14,21],automaticReminders:false,onboarding:false,weekly:false,reminders:false})};
 }catch{return null}
}

async function dispatchOperator(tenantId:string,id:string){
 const p=await prisma.person.findFirst({where:{tenantId,id,isActive:true,user:{isActive:true}},select:{userId:true}});
 if(!p?.userId)throw Error("Account unavailable");
 return p.userId;
}

export async function scheduleFirstGroup(selection:string[],key:string,fingerprint:string,due:number,confirmed:boolean){
 try{
  if(confirmed!==true||!isConsentLiveEnvironment(process.env)||process.env.SCE_CONSENT_DISPATCH!=="enabled"||!Number.isSafeInteger(due)||due<=Date.now()||!Number.isFinite(new Date(due).getTime()))return false;
  const ids=validateCampaignSelection(selection),campaign=validateConsentCampaignKey(key);
  if(isManualReminderRound(campaign))return false;
  const access=await campaignAccess(),{tenantId,actor}=access,operatorId=await dispatchOperator(tenantId,actor.actorPersonId);
  return await withDispatchAdminAuthority(access.deps,actor,operatorId,async tx=>{
   const config=await campaignRuntime(tenantId,tx);
   if(config.mode!=="LIVE"||!config.deliveryEnabled||!await firstInvitationScope(tenantId,ids,tx))return false;
   const review=await reviewRecipients(tenantId,ids,undefined,tx);
   if(!review||review.fingerprint!==fingerprint||review.ready<1||review.ready>25||
     review.templateVersionId!==config.templateVersionId||review.wordingHash!==config.templateWordingHash)return false;
   return (await tx.$executeRaw`INSERT INTO "ConsentDispatchJob" ("tenantId","actor","operatorId","campaign","fingerprint","selection","due") VALUES (${tenantId},${actor.actorPersonId},${operatorId},${campaign},${fingerprint},${ids}::text[],${new Date(due)}) ON CONFLICT DO NOTHING`)===1;
  });
 }catch{return false}
}
export async function myDispatchJobs(cancel?:string){
 try{
  if(!isConsentLiveEnvironment(process.env))return [];
  const access=await campaignAccess(),{tenantId,actor}=access,operatorId=await dispatchOperator(tenantId,actor.actorPersonId);
  const jobs=await withDispatchAdminAuthority(access.deps,actor,operatorId,async tx=>{
   if(cancel)await tx.$executeRaw`UPDATE "ConsentDispatchJob" SET "state"='CANCELLED' WHERE "tenantId"=${tenantId} AND "actor"=${actor.actorPersonId} AND "operatorId"=${operatorId} AND "campaign"=${validateConsentCampaignKey(cancel)} AND "state"='QUEUED'`;
   return tx.$queryRaw<{campaign:string;due:Date;state:string}[]>`SELECT "campaign","due","state" FROM "ConsentDispatchJob" WHERE "tenantId"=${tenantId} AND "actor"=${actor.actorPersonId} AND "operatorId"=${operatorId} AND "state" IN ('QUEUED','RUNNING','REVIEW') ORDER BY "due"`;
  });
  return await sameCampaignActor(access)&&await loadConsentDispatchOperator(prisma,{tenantId,actor:actor.actorPersonId,operatorId})?jobs:[];
 }catch{return []}
}

export async function checkDeliveryStatus(id:string){
 try{
  if(!isConsentLiveEnvironment(process.env)||typeof id!=="string"||!id)return false;
  const access=await campaignAccess(),{tenantId,actor}=access;
  const row=await prisma.consentInvitationDelivery.findFirst({where:{tenantId,state:"SENT",invitation:{tenantId,subjectPersonId:id}},orderBy:{sentAt:"desc"},select:{id:true,providerCheckedAt:true,invitationId:true,reminderOfInvitationId:true,envelopeJson:true,invitation:{select:{subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true,responder:{select:{email:true}}}}}});
  if(!row||row.providerCheckedAt&&Date.now()-row.providerCheckedAt.getTime()<60000)return false;
  const email=await issuedConsentDeliveryMailbox(prisma,tenantId,row.invitation,row.invitation.responder.email,row.envelopeJson,new Date());
  if(!email||!await sameCampaignActor(access))return false;
  const proof=await checkLiveConsentReminderDelivery({tenantId,originalInvitationId:row.reminderOfInvitationId??row.invitationId,recipient:email});
  if(proof.status==="UNKNOWN")return false;
  const operatorId=await dispatchOperator(tenantId,actor.actorPersonId);
  const changed=await withDispatchAdminAuthority(access.deps,actor,operatorId,tx=>tx.consentInvitationDelivery.updateMany({where:{tenantId,id:row.id,state:"SENT",providerCheckedAt:row.providerCheckedAt},data:{providerCheckedAt:new Date(),providerCheckState:proof.status,providerCheckReason:proof.reason}}));
  if(changed.count!==1)return false;
  revalidatePath("/dashboard/mitglieder");
  return true;
 }catch{return false}
}
