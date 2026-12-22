import {createHash,randomUUID} from "node:crypto";
import {Prisma,type PrismaClient} from "@prisma/client";
import {readCsvRouteInputs} from "./csv-recipient-reader";
import {CSV_ROUTE_MARKER,csvRouteMatchesPerson,csvParentName,consentAgeDays,isCsvRouteMarker} from "./csv-recipient-routing";
import {normalizedConsentEmail} from "./email-code-core";
import {readAuthorityPolicyWording,authorityPolicyHash} from "./authority-policy";
import {verifyConsentTemplateVersion} from "./template-version";
import {selfRecipientContactFingerprint} from "./self-recipient-routing";
import {readConsentAuthorityReviewHolds} from "./authority-review-holds";
import {validateCampaignSelection} from "./campaign-recipient-review";

export async function readCsvRoutingPolicies(db:Prisma.TransactionClient,tenantId:string){
 const [templates,policies]=await Promise.all([
  db.personConsentTemplateVersion.findMany({where:{tenantId,status:"APPROVED",wordingJson:{path:["choiceMode"],equals:"CLUB_MEDIA"}},take:2,select:{id:true,wordingHash:true,wordingJson:true}}),
  db.personConsentAuthorityPolicyVersion.findMany({where:{tenantId,status:"APPROVED"},take:2,select:{id:true,wordingHash:true,wordingJson:true}})
 ]);
 if(templates.length!==1||policies.length!==1)return null;
 const [template]=templates,[policy]=policies,wording=readAuthorityPolicyWording(policy.wordingJson);
 if(authorityPolicyHash(wording)!==policy.wordingHash||verifyConsentTemplateVersion({tenantId,versionId:template.id},{tenantId,versionId:template.id,wording:template.wordingJson,wordingHash:template.wordingHash}).wording.choiceMode!=="CLUB_MEDIA")return null;
 return {template,policy,wording};
}
/** Explicit routing-only operation: never creates a membership, user, authority
 * evidence, consent, invitation, delivery, or scheduled job. All data is read
 * again from tenant-bound accepted CSV archives under a serializable transaction.
 */
export async function bindAcceptedCsvRecipientRoutes(db:PrismaClient,scope:{tenantId:string;actorPersonId:string;selection:readonly string[];now:Date}){
 const {tenantId,actorPersonId,now}=scope,ids=validateCampaignSelection(scope.selection).slice().sort();
 return db.$transaction(async tx=>{
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Person" WHERE "tenantId"=${tenantId} AND "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`);
  const [actor,binding,inputs,holds,known,links]=await Promise.all([
   tx.person.findFirst({where:{id:actorPersonId,tenantId,isActive:true},select:{id:true,userId:true}}),
   readCsvRoutingPolicies(tx,tenantId),
   readCsvRouteInputs(tx,tenantId,ids,now),
   readConsentAuthorityReviewHolds(tx,tenantId,ids),
   tx.consentSelfRecipientRoute.findMany({where:{tenantId,subjectPersonId:{in:ids}},select:{subjectPersonId:true,reason:true,revokedAt:true,validUntil:true,templateVersionId:true,wordingHash:true}}),
   tx.guardianRelationship.findMany({where:{tenantId,childPersonId:{in:ids},childPerson:{tenantId},guardianPerson:{tenantId}},take:501,select:{childPersonId:true,notes:true,guardianPerson:{select:{id:true,firstName:true,lastName:true,displayName:true,email:true,isActive:true,dateOfBirth:true}}}})
  ]);
  if(!actor||inputs.profiles.length!==ids.length||!binding||links.length>500)return {bound:0,createdParents:0};
  const {template,policy,wording}=binding,{threshold,today}=consentAgeDays(now);
  const existing=new Map(known.map(r=>[r.subjectPersonId,r]));
  const byChild=new Map<string,typeof links>();
  for(const link of links){const group=byChild.get(link.childPersonId)??[];group.push(link);byChild.set(link.childPersonId,group);}
  const addresses=[...new Set([...inputs.plans.values()].flatMap(p=>p.routes.filter(r=>r.kind==="PARENT").map(r=>r.email)))];
  const candidates=addresses.length?await tx.person.findMany({where:{tenantId,email:{in:addresses,mode:"insensitive"}},take:501,select:{id:true,firstName:true,lastName:true,displayName:true,email:true,isActive:true,dateOfBirth:true,userId:true}}):[];
  const validParent=(p:typeof candidates[number],childId:string)=>p.id!==childId&&p.isActive&&!p.userId&&(!p.dateOfBirth||p.dateOfBirth.toISOString().slice(0,10)<=threshold&&p.dateOfBirth.toISOString().slice(0,10)<=today);
  let bound=0,createdParents=0;
  for(const subject of inputs.profiles){
   const plan=inputs.plans.get(subject.id),route=plan?.routes[0],previous=existing.get(subject.id);
   if(!plan?.scope||!route||holds.get(subject.id)!==false)continue;
   const marker=CSV_ROUTE_MARKER+route.fingerprint;
   if(route.kind==="SELF"){
    // The canonical address must already match. Never overwrite or infer it.
    if(!wording.allowSelfDeclarations||normalizedConsentEmail(subject.email)!==route.email||previous?.revokedAt)continue;
    // Respect explicit manual routes and explicit revocations; don't overwrite
    // a stale CSV binding when the accepted mailbox or policy changed.
    if(previous&&(!isCsvRouteMarker(previous.reason)||previous.reason!==marker||previous.templateVersionId!==template.id||previous.wordingHash!==template.wordingHash))continue;
    if(previous&&previous.validUntil>now)continue;
    const data={reviewedByPersonId:actor.id,templateVersionId:template.id,wordingHash:template.wordingHash,policyVersionId:policy.id,policyWordingHash:policy.wordingHash,
     reason:marker,contactFingerprint:selfRecipientContactFingerprint(subject),reviewedAt:now,validUntil:new Date(+now+604800000),revokedAt:null};
    await tx.consentSelfRecipientRoute.upsert({where:{tenantId_subjectPersonId:{tenantId,subjectPersonId:subject.id}},create:{tenantId,subjectPersonId:subject.id,...data},update:data});
    bound++;
   }else{
    if(!wording.allowGuardianDeclarations||previous||candidates.length>500)continue;
    const childLinks=byChild.get(subject.id)??[];
    // Never replace an existing relationship, and never infer a new guardian
    // from an unrelated Person with a similar name or mailbox alone.
    if(childLinks.length)continue;
    const matches=candidates.filter(person=>csvRouteMatchesPerson(route,person));
    if(matches.length>1||matches.length===1&&!validParent(matches[0],subject.id))continue;
    let parent=matches[0];
    if(!parent){
     const name=csvParentName(route.name,subject.lastName);
     if(!name.firstName||!name.lastName)continue; // insufficient responder name for a canonical Person
     const id="csv-consent-parent-"+createHash("sha256").update(JSON.stringify([tenantId,route.email,route.name.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase()])).digest("hex");
     const found=await tx.person.findFirst({where:{id,tenantId},select:{id:true,firstName:true,lastName:true,displayName:true,email:true,isActive:true,dateOfBirth:true,userId:true}});
     if(found){if(!validParent(found,subject.id)||!csvRouteMatchesPerson(route,found))continue;parent=found;}
     else{parent=await tx.person.create({data:{id,tenantId,...name,email:route.email},select:{id:true,firstName:true,lastName:true,displayName:true,email:true,isActive:true,dateOfBirth:true,userId:true}});createdParents++;}
     candidates.push(parent);
    }
    await tx.guardianRelationship.create({data:{tenantId,childPersonId:subject.id,guardianPersonId:parent.id,relationshipType:"OTHER",isPrimary:true,notes:marker}});
    bound++;
   }
  }
  if(bound)await tx.auditLog.create({data:{tenantId,actorUserId:actor.userId,moduleKey:"people",entityType:"ConsentCsvRouting",entityId:randomUUID(),action:"consent.csv-routing.bind",metadataJson:{count:bound,createdParents,routingOnly:true,templateVersionId:template.id,policyVersionId:policy.id}}});
  return {bound,createdParents};
 },{isolationLevel:"Serializable",timeout:30000});
}
