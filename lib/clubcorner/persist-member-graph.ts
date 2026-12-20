import { createHash,randomUUID } from "node:crypto";
import {Prisma} from "@prisma/client";
import type { PrismaClient, TeamStaffRole } from "@prisma/client";
import type { parseClubcornerMembers } from "./parse-exports";
import { persistClubcornerPersonIdentitiesInTransaction, type IdentityImportContext } from "./persist-person-identities";
import { resolveExisting } from "./resolve-existing";
import { planClubcornerMemberDetails, type MembershipKind } from "./plan-member-details";
import {validateNewGuardianChoices,planNewClubcornerGuardians,guardianDraftId,type NewGuardianChoice} from "./plan-new-guardians";
import {clubcornerContactSnapshot,clubcornerContactEmails,changesArchivedConsentMailbox} from "./contact-snapshot";
import {normalizedConsentEmail} from "../consent/email-code-core";
import {planImportedPersonContacts,emptyCanonicalContacts,normalizeImportContactSnapshot,type PersonImportContactSnapshot,type ImportContactMode} from "../people/import-contacts";
import { isPersonFunctionKey } from "../people/functions";
import { evaluatePlayerBirthYearEligibility } from "../teams/player-birth-year-eligibility";
import {CLUBCORNER_ENTRY_LIMIT} from "./upload-contract";
import {validateClubcornerSourceReview,type ClubcornerSourceReview} from "./review-holds";
import {createCurrentContactReviewManifest} from "./current-contact-coverage";
type Member=ReturnType<typeof parseClubcornerMembers>[number];
type FunctionKind="functionary"|"referee"|"miniReferee";
export type ClubcornerGraphEntry={
 contactSources?:readonly PersonImportContactSnapshot[];
 /** Contact provenance only. Never used by the relationship planner. */
 archivedGuardians?:Member["guardians"];
 member:Member;passNumber?:string|null;
 players:readonly string[];
 staff:readonly {kind:"trainer"|"staff";teamSeasonId:string;role:TeamStaffRole}[];
 functions:readonly {kind:FunctionKind;orgUnitId:string;functionKey:string}[];
 guardianResolutions:readonly {slot:number;guardianPersonId:string}[];
};
export type ClubcornerGraphInput={contactReviewOnly?:true;requestFingerprint?:string;sourceReview?:ClubcornerSourceReview;contactMode?:ImportContactMode;newGuardians?:readonly NewGuardianChoice[];entries:readonly ClubcornerGraphEntry[];membershipTypes:readonly {source:string;target:MembershipKind}[]};
export type ClubcornerGraphReview={contacts?:{snapshots:number;filledFields:number};digest:string;committed:boolean;replayed:boolean;issues:{personId:string;reason:string}[];people:number};
const hash=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const date=(s:string)=>s.trim().replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/,(_,d,m,y)=>y+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0"));
/** Internal worker for SERVER-RESOLVED source rows and reviewed target IDs.
 * No route calls this yet. Caller must authenticate fresh import permissions,
 * build/reconcile the CSV preview and enforce environment mutation policy.
 * This worker revalidates every target tenant/season and never grants access.
 */
export async function persistClubcornerMemberGraph(db:Pick<PrismaClient,"$transaction">,context:IdentityImportContext&{today:string},input:ClubcornerGraphInput,confirmation=""):Promise<ClubcornerGraphReview>{
 if(!input.entries.length||input.entries.length>2000||input.entries.some(e=>e.players.length+e.staff.length+e.functions.length>CLUBCORNER_ENTRY_LIMIT||(e.contactSources?.length??0)>CLUBCORNER_ENTRY_LIMIT))throw Error("Invalid graph import size");
 if(input.contactMode!==undefined&&!["new-only","fill-empty"].includes(input.contactMode))throw Error("Invalid import contact mode");
 const entries=[...input.entries].sort((a,b)=>a.member.personId.localeCompare(b.member.personId));
 const sourceReview=validateClubcornerSourceReview(input.sourceReview,entries.map(e=>e.member.personId));
 // Only the server-resolved contacts-only selection can create current contact provenance.
 if(input.contactReviewOnly!==undefined&&(input.contactReviewOnly!==true||!sourceReview||!input.requestFingerprint||
  input.membershipTypes.length||(input.newGuardians?.length??0)||entries.some(e=>e.players.length||e.staff.length||e.functions.length||e.guardianResolutions.length||
   e.member.guardians.length||e.member.membership.active||e.member.membership.type||e.member.membership.since||
   e.member.player.active||e.member.trainer.active||e.member.staff.active||e.member.functionary.active||e.member.referee.active||e.member.miniReferee.active)))throw Error("Invalid contacts-only graph");
 // Reject an archive-changing raw mailbox before transaction/replay. The graph
 // builder separately checks the original matched player rows before deduplication.
 if(input.contactReviewOnly&&entries.some(entry=>[
  ...clubcornerContactEmails({...entry.member,guardians:entry.archivedGuardians??entry.member.guardians}),
  ...(entry.contactSources??[]).flatMap(data=>[data.emails.private,data.emails.business,...data.guardians.map(g=>g.email)])
 ].some(changesArchivedConsentMailbox)))throw Error("Invalid contacts-only mailbox archive");
 const newGuardians=validateNewGuardianChoices(entries.map(e=>e.member),input.newGuardians);
 const draftIds=new Set(newGuardians.map(guardianDraftId));
 if(newGuardians.some(g=>!entries.some(e=>e.guardianResolutions.some(r=>r.guardianPersonId===guardianDraftId(g)))))throw Error("Unused guardian draft");
 for(const entry of entries)for(const resolution of entry.guardianResolutions)if(resolution.guardianPersonId.startsWith("draft:")&&!draftIds.has(resolution.guardianPersonId))throw Error("Unknown guardian draft");
 const source="CLUBCORNER:"+context.clubNumber+":GRAPH";
 if(input.requestFingerprint!==undefined&&!/^[a-f0-9]{64}$/.test(input.requestFingerprint))throw Error("Invalid Clubcorner request fingerprint");
 const graphFingerprint=hash(sourceReview?["member-graph-v4",context.tenantId,source,entries,input.membershipTypes,newGuardians,input.contactMode??"new-only",sourceReview]:["member-graph-v3",context.tenantId,source,entries,input.membershipTypes,newGuardians,input.contactMode??"new-only"]);
 const fingerprint=input.requestFingerprint?hash(["member-graph-v5",graphFingerprint,input.requestFingerprint]):graphFingerprint;
 const execute=()=>db.$transaction(async tx=>{
  const identities=entries.map(e=>({...e.member,passNumber:e.passNumber}));
  const identityReview=await persistClubcornerPersonIdentitiesInTransaction(tx,context,identities);
  const prior=await tx.clubcornerImportRun.findUnique({where:{tenantId_source_fingerprint:{tenantId:context.tenantId,source,fingerprint}}});
  if(prior){if(confirmation&&confirmation!==prior.reviewDigest)throw Error("Stale graph review");return {digest:prior.reviewDigest,committed:true,replayed:true,issues:[],people:entries.length};}
  const [people,mappings,teams,units,memberships,links,squads,staff,functions,contactSnapshots]=await Promise.all([
   tx.person.findMany({where:{tenantId:context.tenantId},select:{id:true,firstName:true,lastName:true,dateOfBirth:true,updatedAt:true,email:true,phone:true,street:true,houseNumber:true,postalCode:true,city:true,country:true},orderBy:{id:"asc"}}),
   tx.personExternalIdentity.findMany({where:{tenantId:context.tenantId,source:"CLUBCORNER:"+context.clubNumber},orderBy:{id:"asc"}}),
   tx.teamSeason.findMany({where:{team:{tenantId:context.tenantId,isActive:true},season:{isActive:true},status:"ACTIVE"},select:{id:true,updatedAt:true,team:{select:{ageGroup:true}},season:{select:{startDate:true}}},orderBy:{id:"asc"}}),
   tx.orgUnit.findMany({where:{tenantId:context.tenantId,status:"ACTIVE",archivedAt:null},select:{id:true,updatedAt:true},orderBy:{id:"asc"}}),
   tx.personMembership.findMany({where:{tenantId:context.tenantId},orderBy:{id:"asc"}}),
   tx.guardianRelationship.findMany({where:{tenantId:context.tenantId},orderBy:{id:"asc"}}),
   tx.playerSquadMember.findMany({where:{person:{tenantId:context.tenantId},teamSeason:{team:{tenantId:context.tenantId}}},orderBy:{id:"asc"}}),
   tx.teamStaffAssignment.findMany({where:{person:{tenantId:context.tenantId},teamSeason:{team:{tenantId:context.tenantId}}},orderBy:{id:"asc"}}),
   tx.personAssignment.findMany({where:{tenantId:context.tenantId},orderBy:{id:"asc"}}),
   tx.personImportContactSnapshot.findMany({where:{tenantId:context.tenantId,source:"CLUBCORNER:"+context.clubNumber,externalPersonId:{in:entries.map(e=>e.member.personId)}},select:{id:true,personId:true,externalPersonId:true,fingerprint:true,createdAt:true},orderBy:{id:"asc"}}),
  ]);
  const byExternal=new Map(mappings.map(m=>[m.personId,m.externalPersonId]));
  const resolved=resolveExisting(identities,people.map(p=>({id:p.id,firstName:p.firstName,lastName:p.lastName,birthDate:p.dateOfBirth?.toISOString().slice(0,10)??"",externalPersonId:byExternal.get(p.id)})));
  const teamIds=new Map(teams.map(t=>[t.id,t])),unitIds=new Set(units.map(u=>u.id));
  const newGuardianPlan=planNewClubcornerGuardians(entries.map(e=>e.member),newGuardians,people);
  const issues=[...identityReview.issues,...newGuardianPlan.issues.map(g=>({personId:g.personId,reason:g.reason}))];
  const contactPeopleById=new Map(people.map(p=>[p.id,p])),snapshotOwners=new Map<string,Set<string>>(),snapshotHashes=new Map<string,Set<string>>();
  for(const snapshot of contactSnapshots){const owners=snapshotOwners.get(snapshot.externalPersonId)??new Set<string>();owners.add(snapshot.personId);snapshotOwners.set(snapshot.externalPersonId,owners);const hashes=snapshotHashes.get(snapshot.externalPersonId)??new Set<string>();hashes.add(snapshot.fingerprint);snapshotHashes.set(snapshot.externalPersonId,hashes);}
  const contactPlans=entries.map((entry,index)=>{
   const resolution=resolved[index],person=resolution.action==="match"?contactPeopleById.get(resolution.targetId):null;
   const snapshot=clubcornerContactSnapshot({...entry.member,guardians:entry.archivedGuardians??entry.member.guardians}),fingerprint=hash(snapshot);
   if([...(snapshotOwners.get(entry.member.personId)??[])].some(id=>id!==person?.id))issues.push({personId:entry.member.personId,reason:"source-contact-owner-needs-review"});
   const variants=new Map([[fingerprint,{snapshot,fingerprint,sourceRecordKind:"MEMBER_DIRECTORY"}]]);
   for(const raw of entry.contactSources??[]){const data=normalizeImportContactSnapshot(raw),key=hash(data);if(!variants.has(key))variants.set(key,{snapshot:data,fingerprint:key,sourceRecordKind:"PLAYER_REGISTER"});}
   if(input.contactReviewOnly&&[...variants.values()].some(({snapshot:data})=>[data.emails.private,data.emails.business,...data.guardians.map(g=>g.email)].some(email=>email&&!normalizedConsentEmail(email))))issues.push({personId:entry.member.personId,reason:"invalid-email"});
   const archives=[...variants.values()].filter(v=>!snapshotHashes.get(entry.member.personId)?.has(v.fingerprint));
   return {snapshot,archives,variants:[...variants.keys()],
    patch:planImportedPersonContacts(snapshot,{isNew:resolution.action==="create",mode:input.contactMode??"new-only",existing:person??emptyCanonicalContacts(),firstName:entry.member.firstName,lastName:entry.member.lastName})};
  });
  const contactCounts={snapshots:contactPlans.reduce((n,p)=>n+p.archives.length,0),filledFields:contactPlans.reduce((n,p)=>n+Object.keys(p.patch).length,0)};
  const details=entries.map((entry,index)=>{
   const resolvedPerson=resolved[index];
   const id=resolvedPerson.action==="match"?resolvedPerson.targetId:null;
   const member=entry.member;
   const fail=(reason:string)=>issues.push({personId:member.personId,reason});
   if(resolvedPerson.action==="review")fail(resolvedPerson.reason!);
   const detail=planClubcornerMemberDetails(member,{today:context.today,subjectPersonId:id,membershipTypes:input.membershipTypes,
    existingMemberships:memberships.filter(m=>m.personId===id).map(m=>({id:m.id,membershipType:m.membershipType,status:m.status,startsAt:m.startsAt.toISOString().slice(0,10)})),
    guardianResolutions:entry.guardianResolutions,tenantGuardianPersonIds:[...people.map(p=>p.id),...newGuardianPlan.creations.map(g=>g.draftId)],
    existingGuardianLinks:links.filter(l=>l.childPersonId===id)});
   for(const issue of detail.issues)fail(issue.area+":"+issue.reason);
   if(member.player.active!==Boolean(entry.players.length))fail("player-assignment-review-required");
   for(const kind of ["trainer","staff"] as const)if(member[kind].active!==entry.staff.some(s=>s.kind===kind))fail(kind+"-assignment-review-required");
   for(const kind of ["functionary","referee","miniReferee"] as const)if(member[kind].active!==entry.functions.some(f=>f.kind===kind))fail(kind+"-assignment-review-required");
   for(const teamId of new Set(entry.players)){
    const team=teamIds.get(teamId);
    if(!team){fail("invalid-player-team");continue;}
    if(!evaluatePlayerBirthYearEligibility({categoryCode:team.team.ageGroup,seasonStartDate:team.season.startDate,birthDate:new Date(date(member.birthDate)+"T00:00:00Z")}).ok)fail("player-birth-year-review-required");
    if(squads.some(s=>s.personId===id&&s.teamSeasonId===teamId&&s.status!=="ACTIVE"))fail("existing-squad-status-needs-review");
   }
   for(const s of entry.staff)if(!["trainer","staff"].includes(s.kind)||!teamIds.has(s.teamSeasonId)||!["TRAINER","ASSISTANT","PHYSIO","CARE","EQUIPMENT"].includes(s.role))fail("invalid-staff-target");
   for(const f of entry.functions){
    if(!["functionary","referee","miniReferee"].includes(f.kind)||!unitIds.has(f.orgUnitId)||!isPersonFunctionKey(f.functionKey))fail("invalid-function-target");
    if(functions.some(a=>a.personId===id&&a.orgUnitId===f.orgUnitId&&a.functionKey===f.functionKey&&!a.teamId&&!a.seasonId&&a.status!=="ACTIVE"))fail("existing-function-status-needs-review");
   }
   return detail;
  });
  const digest=hash([fingerprint,context.actorUserId,context.today,identityReview.digest,people,mappings,teams,units,memberships,links,squads,staff,functions,contactSnapshots,...(input.contactReviewOnly?["contacts-review-v1"]:[])]);
  const review:ClubcornerGraphReview={contacts:contactCounts,digest,committed:false,replayed:false,issues,people:entries.length};
  if(issues.length||!confirmation)return review;
  if(confirmation!==digest)throw Error("Stale graph review");
  await persistClubcornerPersonIdentitiesInTransaction(tx,context,identities,identityReview.digest);
  const finalMappings=await tx.personExternalIdentity.findMany({where:{tenantId:context.tenantId,source:"CLUBCORNER:"+context.clubNumber,externalPersonId:{in:entries.map(e=>e.member.personId)}},select:{externalPersonId:true,personId:true}});
  const ids=new Map(finalMappings.map(m=>[m.externalPersonId,m.personId]));
  const personId=(external:string)=>{const id=ids.get(external);if(!id)throw Error("Missing committed identity");return id;};
  const draftPersonIds=new Map(newGuardianPlan.creations.map(g=>[g.draftId,randomUUID()]));
  if(newGuardianPlan.creations.length)await tx.person.createMany({data:newGuardianPlan.creations.map(g=>({id:draftPersonIds.get(g.draftId)!,tenantId:context.tenantId,firstName:g.firstName,lastName:g.lastName,email:g.email||null}))});
  const contactData=entries.flatMap((entry,index)=>contactPlans[index].archives.map(archive=>({...(input.contactReviewOnly?{id:randomUUID()}:{}),tenantId:context.tenantId,personId:personId(entry.member.personId),source:"CLUBCORNER:"+context.clubNumber,externalPersonId:entry.member.personId,sourceRecordKind:archive.sourceRecordKind,fingerprint:archive.fingerprint,contactJson:archive.snapshot as Prisma.InputJsonValue})));
  if(contactData.length)await tx.personImportContactSnapshot.createMany({data:contactData});
  const contactPatches=entries.flatMap((entry,index)=>Object.keys(contactPlans[index].patch).length?[{id:personId(entry.member.personId),patch:contactPlans[index].patch}]:[]);
  if(contactPatches.length)await tx.$executeRaw(Prisma.sql`
   UPDATE "Person" AS target SET
    "email"=COALESCE(source.patch->>'email',target."email"),
    "phone"=COALESCE(source.patch->>'phone',target."phone"),
    "street"=COALESCE(source.patch->>'street',target."street"),
    "postalCode"=COALESCE(source.patch->>'postalCode',target."postalCode"),
    "city"=COALESCE(source.patch->>'city',target."city"),
    "country"=COALESCE(source.patch->>'country',target."country"),
    "updatedAt"=NOW()
   FROM jsonb_to_recordset(${JSON.stringify(contactPatches)}::jsonb) AS source(id text,patch jsonb)
   WHERE target."id"=source.id AND target."tenantId"=${context.tenantId}
  `);
  const membershipData=entries.flatMap((e,i)=>details[i].memberships.filter(m=>m.action==="create").map(m=>({tenantId:context.tenantId,personId:personId(e.member.personId),membershipType:m.membershipType,status:m.status,startsAt:new Date(m.startsAt+"T00:00:00Z")})));
  const guardianData=entries.flatMap((e,i)=>details[i].guardians.filter(g=>g.action==="create").map(g=>({tenantId:context.tenantId,childPersonId:personId(e.member.personId),guardianPersonId:draftPersonIds.get(g.guardianPersonId)??g.guardianPersonId,relationshipType:g.relationshipType,isPrimary:g.isPrimary})));
  const squadData=entries.flatMap(e=>[...new Set(e.players)].filter(teamSeasonId=>!squads.some(s=>s.personId===personId(e.member.personId)&&s.teamSeasonId===teamSeasonId)).map(teamSeasonId=>({personId:personId(e.member.personId),teamSeasonId,isWebsiteVisible:false,showInMatchPlan:false})));
  const staffData=entries.flatMap(e=>e.staff.filter((s,i,all)=>all.findIndex(x=>x.teamSeasonId===s.teamSeasonId&&x.role===s.role)===i&&!staff.some(x=>x.personId===personId(e.member.personId)&&x.teamSeasonId===s.teamSeasonId&&x.role===s.role)).map(s=>({personId:personId(e.member.personId),teamSeasonId:s.teamSeasonId,role:s.role,updatedBy:context.actorUserId,readDocuments:false,recordAttendance:false})));
  const functionData=entries.flatMap(e=>e.functions.filter((f,i,all)=>all.findIndex(x=>x.orgUnitId===f.orgUnitId&&x.functionKey===f.functionKey)===i&&!functions.some(a=>a.personId===personId(e.member.personId)&&a.orgUnitId===f.orgUnitId&&a.functionKey===f.functionKey&&!a.teamId&&!a.seasonId)).map(f=>({tenantId:context.tenantId,personId:personId(e.member.personId),orgUnitId:f.orgUnitId,functionKey:f.functionKey})));
  if(membershipData.length)await tx.personMembership.createMany({data:membershipData});
  if(guardianData.length)await tx.guardianRelationship.createMany({data:guardianData});
  if(squadData.length)await tx.playerSquadMember.createMany({data:squadData});
  if(staffData.length)await tx.teamStaffAssignment.createMany({data:staffData});
  if(functionData.length)await tx.personAssignment.createMany({data:functionData});
  // Source capacities are set only for newly created people; manual profiles stay intact.
  for(const [field,active] of [["isPlayer",(m:Member)=>m.player.active],["isTrainer",(m:Member)=>m.trainer.active],["isFunctionary",(m:Member)=>m.functionary.active],["isReferee",(m:Member)=>m.referee.active||m.miniReferee.active]] as const){
   const newIds=entries.filter((e,i)=>resolved[i].action==="create"&&active(e.member)).map(e=>personId(e.member.personId));
   if(newIds.length)await tx.person.updateMany({where:{tenantId:context.tenantId,id:{in:newIds}},data:{[field]:true}});
  }
  // Bind the accepted review to exact snapshots, including reused archive rows.
  // Never infer current addresses from archive timestamps or mint provenance on replay.
  const currentContactRefs:{personId:string;snapshotId:string;fingerprint:string}[]=[];
  if(input.contactReviewOnly){
   const key=(external:string,fingerprint:string)=>JSON.stringify([external,fingerprint]);
   const snapshotsBySource=new Map(contactSnapshots.map(snapshot=>[key(snapshot.externalPersonId,snapshot.fingerprint),{id:snapshot.id,personId:snapshot.personId}]));
   for(const snapshot of contactData){if(!snapshot.id)throw Error("Missing current contact snapshot");snapshotsBySource.set(key(snapshot.externalPersonId,snapshot.fingerprint),{id:snapshot.id,personId:snapshot.personId});}
   const owners=new Set<string>();
   for(const [index,entry] of entries.entries()){
    const owner=personId(entry.member.personId);
    if(owners.has(owner))throw Error("Duplicate reviewed contact subject");owners.add(owner);
    for(const fingerprint of contactPlans[index].variants){
     const snapshot=snapshotsBySource.get(key(entry.member.personId,fingerprint));
     if(!snapshot||snapshot.personId!==owner)throw Error("Missing reviewed contact binding");
     currentContactRefs.push({personId:owner,snapshotId:snapshot.id,fingerprint});
    }
   }
  }
  const summaryJson={version:1,...(input.contactReviewOnly?{contactReview:createCurrentContactReviewManifest(context.tenantId,source,entries.length,currentContactRefs)}:{}),...(input.requestFingerprint?{requestFingerprint:input.requestFingerprint}:{}),...(sourceReview?{sourceReview}:{}),people:entries.length,memberships:membershipData.length,guardianPeople:newGuardianPlan.creations.length,guardianLinks:guardianData.length,players:squadData.length,staff:staffData.length,functions:functionData.length,contactSnapshots:contactCounts.snapshots,contactFields:contactCounts.filledFields};
  const run=await tx.clubcornerImportRun.create({data:{summaryJson,tenantId:context.tenantId,source,fingerprint,reviewDigest:digest,actorUserId:context.actorUserId,createdCount:resolved.filter(p=>p.action==="create").length+newGuardianPlan.creations.length,matchedCount:resolved.filter(p=>p.action==="match").length}});
  if(currentContactRefs.length){
   const linked=await tx.clubcornerContactReviewSnapshot.createMany({data:currentContactRefs.map(({personId,snapshotId})=>({personId,snapshotId,tenantId:context.tenantId,importRunId:run.id}))});
   if(linked.count!==currentContactRefs.length)throw Error("Incomplete reviewed contact bindings");
  }
  await tx.auditLog.create({data:{tenantId:context.tenantId,actorUserId:context.actorUserId,moduleKey:"people",entityType:"ClubcornerImportRun",entityId:run.id,action:"clubcorner.graph.import",metadataJson:{...(input.contactReviewOnly?{contactReviewSnapshots:currentContactRefs.length}:{}),contactSnapshots:contactCounts.snapshots,contactFields:contactCounts.filledFields,guardianPeople:newGuardianPlan.creations.length,memberships:membershipData.length,guardians:guardianData.length,players:squadData.length,staff:staffData.length,functions:functionData.length}}});
  return {...review,committed:true};
 },{isolationLevel:"Serializable",timeout:30000});
 for(let attempt=0;;attempt++){try{return await execute();}catch(error){if(attempt>=2||typeof error!=="object"||error===null||!("code" in error)||error.code!=="P2034")throw error;}}
}


