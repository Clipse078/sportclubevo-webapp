import {normalizePeopleAccessEmail} from "../admin/people-access/email-normalize";
import {normalizedConsentEmail} from "../consent/email-code-core";
import {parseClubcornerMembers,parseClubcornerPlayers} from "./parse-exports";
import {buildParsedClubcornerPreview} from "./preview";
import {applyClubcornerTeamChoices} from "./review-team-choices";
import {invalidClubcornerIdentityFields,resolveExisting} from "./resolve-existing";
import {planClubcornerMemberDetails,normalizeClubcornerMembershipDate,type ExistingMembership,type ExistingGuardianLink} from "./plan-member-details";
import {validateClubcornerDetailChoices,membershipSources,hasSourceMembership} from "./review-detail-choices";
import {planNewClubcornerGuardians,guardianDraftId} from "./plan-new-guardians";
import {validateClubcornerRoleChoices,clubcornerRoleSources,indexMemberRoles} from "./review-role-choices";
import {clubcornerContactSnapshot,distinctClubcornerContactSources} from "./contact-snapshot";
import {CLUBCORNER_UPLOAD_LIMIT,CLUBCORNER_ENTRY_LIMIT,clubcornerSelection} from "./upload-contract";
import {buildClubcornerSourceReview,validClubcornerHoldText} from "./review-holds";
export type UploadSnapshot={
 tenantId:string;
 memberships?:readonly (ExistingMembership&{personId:string})[];
 orgUnits?:readonly {id:string;name:string}[];
 guardianLinks?:readonly (ExistingGuardianLink&{childPersonId:string})[];
 teams:readonly {id:string;teamId:string;tenantId:string;displayName:string;name:string;shortName:string|null;seasonName:string}[];
 people:readonly {id:string;firstName:string;lastName:string;birthDate:string;imageUrl:string|null}[];
};
export type ClubcornerUploadFiles={members:Uint8Array;players:Uint8Array;teamChoices?:unknown;detailChoices?:unknown;guardianQuery?:unknown;roleChoices?:unknown;contactMode?:unknown;holdUnresolved?:unknown;selection?:unknown};
export type UploadPreviewDependencies={
 authorize:()=>Promise<{tenantId:string;today?:string}|null>;
 loadSnapshot:(tenantId:string)=>Promise<UploadSnapshot>;
 today?:()=>string;
};
/** Authenticates before opening either file. Read-only, bounded and private. */
export async function inspectClubcornerUpload(expectedTenantId:string,readFiles:()=>Promise<ClubcornerUploadFiles>,page:number,dependencies:UploadPreviewDependencies){
 const access=await dependencies.authorize();
 if(!access||access.tenantId!==expectedTenantId)throw Error("Clubcorner access denied");
 const files=await readFiles();
 if(files.holdUnresolved!==undefined&&typeof files.holdUnresolved!=="boolean")throw Error("Invalid Clubcorner hold review");
 if(!(files.members instanceof Uint8Array)||!(files.players instanceof Uint8Array)||!files.members.length||!files.players.length||files.members.length+files.players.length>CLUBCORNER_UPLOAD_LIMIT)throw Error("Invalid Clubcorner upload size");
 if(files.contactMode!==undefined&&!["new-only","fill-empty"].includes(files.contactMode as string))throw Error("Invalid import contact mode");
 const contactMode=files.contactMode==="fill-empty"?"fill-empty" as const:"new-only" as const;
 const selection=clubcornerSelection(files.selection,files.holdUnresolved);
 const contactsOnly=selection==="contacts";
 const directory=parseClubcornerMembers(files.members),players=parseClubcornerPlayers(files.players);
 // Keep the original contact fields for archival. A directory entry alone never
 // grants a role, changes a squad or establishes a legal guardian relationship.
 const members=contactsOnly?directory.map(m=>({...m,
  player:{...m.player,active:false},trainer:{...m.trainer,active:false},staff:{...m.staff,active:false},
  functionary:{...m.functionary,active:false},referee:{...m.referee,active:false},miniReferee:{...m.miniReferee,active:false},
  membership:{active:false,type:"",since:""},guardians:[],
 })):directory;
 if(!members.length||members.length>2000||players.length>12000)throw Error("Invalid Clubcorner record count");
 if(members.some(m=>!validClubcornerHoldText(m.personId))||players.some(p=>!validClubcornerHoldText(p.passNumber)))throw Error("Invalid Clubcorner source reference");
 const snapshot=await dependencies.loadSnapshot(access.tenantId);
 if(snapshot.tenantId!==access.tenantId)throw Error("Clubcorner snapshot scope mismatch");
 const teams=snapshot.teams.filter(t=>t.tenantId===access.tenantId).map(team=>({
  id:team.id,externalIds:[],aliases:[team.name,team.shortName??"",team.displayName],
 }));
 const base=buildParsedClubcornerPreview({members,players,teams,functions:[]});
 const targets=snapshot.teams.filter(t=>t.tenantId===access.tenantId).map(t=>({id:t.id,name:t.displayName+" · "+t.seasonName}));
 const prepared=applyClubcornerTeamChoices(base,files.teamChoices??[],targets);
 // Until a distinct Clubcorner source namespace is configured, only propose
 // name/DOB matches. The SFV API clubId is NOT the Clubcorner club number.
 const identityPlans=resolveExisting(members,snapshot.people);
 const people=new Map(snapshot.people.map(p=>[p.id,p]));
 const today=dependencies.today?.()??access.today??new Date().toISOString().slice(0,10);
 const detailChoices=validateClubcornerDetailChoices(members,files.detailChoices,snapshot.people.map(p=>p.id),today);
 if(files.guardianQuery!==undefined&&(typeof files.guardianQuery!=="string"||files.guardianQuery.length>100))throw Error("Invalid Clubcorner detail choices");
 const guardianQuery=typeof files.guardianQuery==="string"?files.guardianQuery.trim():"";
 const newGuardianPlan=planNewClubcornerGuardians(members,detailChoices.newGuardians??[],snapshot.people);
 // Index valid drafts once. Each member can select at most two guardian slots.
 const draftOwners=new Map(newGuardianPlan.creations.map(g=>[g.draftId,g.personId] as const));
 const roleChoices=validateClubcornerRoleChoices(members,files.roleChoices,snapshot.orgUnits?.map(u=>u.id)??[]);
 const rolesFor=indexMemberRoles(roleChoices);
 const roleSources=clubcornerRoleSources(members);
 const typeChoices=detailChoices.membershipTypes;
 const startChoices=new Map(detailChoices.membershipStarts.map(c=>[c.personId,c.startsAt]));
 const guardianChoices=new Map<string,typeof detailChoices.guardians>();
 for(const choice of detailChoices.guardians){const group=guardianChoices.get(choice.personId)??[];group.push(choice);guardianChoices.set(choice.personId,group);}
 const membershipsByPerson=new Map<string,ExistingMembership[]>(),linksByPerson=new Map<string,ExistingGuardianLink[]>();
 for(const m of snapshot.memberships??[]){const group=membershipsByPerson.get(m.personId)??[];group.push(m);membershipsByPerson.set(m.personId,group);}
 for(const g of snapshot.guardianLinks??[]){const group=linksByPerson.get(g.childPersonId)??[];group.push(g);linksByPerson.set(g.childPersonId,group);}
 const nameKey=(p:{firstName:string;lastName:string})=>JSON.stringify([p.firstName,p.lastName].map(v=>v.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase()));
 const existingNames=new Set(snapshot.people.map(nameKey));
 // Contacts-only coverage must exclude addresses the consent recipient gate rejects.
 const email=(value:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)&&(!contactsOnly||normalizedConsentEmail(value.normalize("NFC"))!==null);
 // Counts only. Contact data never grants responder authority or joins subjects.
 const mailboxUse=new Map<string,number>();
 let withEmail=0,withMultiple=0,personAddresses=0;
 const rows=prepared.entries.map((entry,i)=>{
  const m=entry.member,proposed=identityPlans[i];
  const invalidFields=invalidClubcornerIdentityFields(m,entry.playerRows[0]?.passNumber);
  const identity=invalidFields?{action:"review" as const,reason:"invalid-identity"}:
   proposed.action==="create"&&existingNames.has(nameKey(m))?{action:"review" as const,reason:"existing-name-needs-review"}:proposed;
  const contactEmails=(p:Pick<typeof m,"email"|"businessEmail"|"guardians">)=>[p.email,p.businessEmail,...p.guardians.map(g=>g.email)];
  const contacts=[...contactEmails(directory[i]),...entry.playerRows.flatMap(contactEmails)].filter(Boolean);
  const roles=rolesFor(m);
  const unresolvedAssignments=entry.unresolved.filter(u=>u.kind!=="functionary"||!roles.choices.some(c=>c.kind==="functionary"));
  const reasons=[...unresolvedAssignments.map(u=>u.kind+":"+u.reason)];
  // Scope the whole person. A pass alone is not an active role, and a selected
  // coach who plays still needs every team and role checked.
  const staff=m.trainer.active||m.staff.active||m.functionary.active||m.referee.active||m.miniReferee.active;
  if(selection==="staff"&&!staff)reasons.push("outside-staff-selection");
  if(selection==="active"&&!staff&&!m.player.active&&!m.membership.active)reasons.push("no-active-role");
  const teamAssignments=entry.assignments.filter(a=>a.kind!=="functionary");
  const functions=roles.choices.filter(c=>"functionKey" in c);
  if(teamAssignments.length+functions.length>CLUBCORNER_ENTRY_LIMIT)reasons.push("assignment-limit");
  try{
   clubcornerContactSnapshot(directory[i]);
   if(entry.playerRows.length<=CLUBCORNER_ENTRY_LIMIT){
    for(const row of entry.playerRows)clubcornerContactSnapshot(row);
   }else if(distinctClubcornerContactSources(entry.playerRows).length>CLUBCORNER_ENTRY_LIMIT){
    reasons.push("contact-source-limit");
   }
  }catch{reasons.push("contact-data-review");}
  if(identity.action==="review")reasons.push("identity:"+identity.reason);
  if(!contactsOnly&&!contacts.some(email))reasons.push("missing-contact");
  if(contacts.some(e=>!email(e)))reasons.push("invalid-email");
  if(roles.unresolved.some(r=>r.kind==="trainer"||r.kind==="staff"))reasons.push("staff-role-review");
  if(roles.unresolved.some(r=>r.kind==="referee"||r.kind==="miniReferee"))reasons.push("referee-role-review");
  const subjectPersonId=identity.action==="match"?identity.targetId:null;
  const selectedGuardians=guardianChoices.get(m.personId)??[];
  const detailPlan=planClubcornerMemberDetails({...m,membership:{...m.membership,since:startChoices.get(m.personId)??m.membership.since}},{
   today,subjectPersonId,membershipTypes:typeChoices,existingMemberships:subjectPersonId?membershipsByPerson.get(subjectPersonId)??[]:[],
   guardianResolutions:selectedGuardians,tenantGuardianPersonIds:selectedGuardians.map(g=>g.guardianPersonId).filter(id=>people.has(id)||draftOwners.has(id)),
   existingGuardianLinks:subjectPersonId?linksByPerson.get(subjectPersonId)??[]:[],
  });
  for(const issue of newGuardianPlan.issues.filter(g=>g.personId===m.personId))detailPlan.issues.push({area:"guardian",source:String(issue.slot),reason:issue.reason});
  if(detailPlan.issues.some(i=>i.area==="membership"))reasons.push("membership-review");
  if(detailPlan.issues.some(i=>i.area==="guardian"))reasons.push("guardian-review");
  if(contactsOnly&&!reasons.length){
   const addresses=new Set(contacts.map(value=>normalizePeopleAccessEmail(value.normalize("NFC"))));
   if(addresses.size)withEmail++;
   if(addresses.size>1)withMultiple++;
   personAddresses+=addresses.size;
   for(const address of addresses)mailboxUse.set(address,(mailboxUse.get(address)??0)+1);
  }
  const existing=identity.action==="match"?people.get(identity.targetId):undefined;
  // Include the source role even when its team or exact staff function is unresolved.
  const original=directory[i];
  const sourceRoles = [
   original.player.active && "SPIELER", original.trainer.active && "TRAINER", original.staff.active && "STAFF",
   original.functionary.active && "VEREINSFUNKTIONAER", original.referee.active && "SCHIEDSRICHTER",
   original.miniReferee.active && "MINI_SR", original.membership.active && "MITGLIED",
  ].filter((role): role is string => typeof role === "string");
  return {sourceRoles,personId:m.personId,firstName:m.firstName,lastName:m.lastName,imageUrl:existing?.imageUrl??null,
   identity:identity.action==="create"?"new" as const:identity.action==="match"?"existing" as const:"review" as const,
   hasContact:contacts.some(email),guardianCount:m.guardians.length,unresolvedAssignments,
   roles:roles.choices.map(c=>"role" in c?{kind:c.kind,role:c.role}:{kind:c.kind,orgUnitId:c.orgUnitId,functionKey:c.functionKey}),
   details:{membership:hasSourceMembership(m)?{sourceType:m.membership.type,startsAt:startChoices.get(m.personId)??normalizeClubcornerMembershipDate(m.membership.since)??"",status:detailPlan.memberships.length?detailPlan.memberships[0].action:"review" as const}:null,
    guardians:m.guardians.map(g=>({slot:g.sourceSlot,guardianPersonId:selectedGuardians.find(c=>c.slot===g.sourceSlot)?.guardianPersonId??"",status:detailPlan.guardians.find(p=>p.sourceSlot===g.sourceSlot)?.action??"review"})),
    issues:detailPlan.issues},
   teams:teamAssignments.map(a=>({kind:a.kind,name:snapshot.teams.find(t=>t.id===a.targetId)?.displayName??""})),
   reasons:[...new Set(reasons)]};
 });
 // A new guardian must still have its source slot in the included graph.
 // Propagate holds across shared drafts before counting or paginating rows.
 if(files.holdUnresolved===true&&newGuardianPlan.creations.length){
  const dependents=new Map<string,Set<typeof rows[number]>>();
  for(const row of rows){
   for(const guardian of row.details.guardians){
    const owner=draftOwners.get(guardian.guardianPersonId);
    if(!owner||owner===row.personId)continue;
    const group=dependents.get(owner)??new Set<typeof rows[number]>();
    group.add(row);
    dependents.set(owner,group);
   }
  }
  const queue=rows.filter(row=>row.reasons.length>0);
  for(let i=0;i<queue.length;i++){
   const owner=queue[i].personId;
   for(const row of dependents.get(owner)??[]){
    if(!row.reasons.length)queue.push(row);
    if(!row.reasons.includes("guardian-review"))row.reasons.push("guardian-review");
    for(const guardian of row.details.guardians){
     if(draftOwners.get(guardian.guardianPersonId)!==owner)continue;
     guardian.status="review";
     row.details.issues.push({area:"guardian",source:String(guardian.slot),reason:"guardian-draft-source-held"});
    }
   }
  }
 }
 const sourceReview=files.holdUnresolved===true?buildClubcornerSourceReview(files,rows,prepared.unresolvedPlayers):undefined;
 const includedRows=sourceReview?rows.filter(r=>!r.reasons.length):rows;
 const holdReview={enabled:Boolean(sourceReview),heldPeople:sourceReview?.heldPeople.length??0,heldPlayers:sourceReview?.heldPlayers.length??0,includedPeople:includedRows.length,includedNew:includedRows.filter(r=>r.identity==="new").length,includedExisting:includedRows.filter(r=>r.identity==="existing").length};
 const pageSize=50,pages=Math.max(1,Math.ceil(rows.length/pageSize));
 const currentPage=Math.min(pages,Math.max(1,Number.isFinite(page)?Math.trunc(page):1));
 const pageRows=rows.slice((currentPage-1)*pageSize,currentPage*pageSize);
 const draftOptions=(detailChoices.newGuardians??[]).map(g=>({id:guardianDraftId(g),name:g.firstName+" "+g.lastName+" (neu)"}));
 const selectedIds=new Set(pageRows.flatMap(r=>r.details.guardians.map(g=>g.guardianPersonId)).filter(Boolean));
 const normal=(value:string)=>value.normalize("NFC").toLowerCase().trim();
 const query=normal(guardianQuery).split(/\s+/).filter(Boolean);
 const guardianMatches=(members.some(m=>m.guardians.length)?snapshot.people:[]).filter(p=>query.every(word=>normal(p.firstName+" "+p.lastName).includes(word))).sort((a,b)=>(a.lastName+" "+a.firstName).localeCompare(b.lastName+" "+b.firstName)||a.id.localeCompare(b.id));
 const options=new Map(guardianMatches.slice(0,100).map(p=>[p.id,{id:p.id,name:p.firstName+" "+p.lastName}]));
 for(const option of draftOptions.slice(0,100))options.set(option.id,option);
 for(const option of draftOptions)if(selectedIds.has(option.id))options.set(option.id,option);
 for(const id of selectedIds){const person=people.get(id);if(person)options.set(id,{id,name:person.firstName+" "+person.lastName});}
 const preview={holdReview,contactMode,roleReview:{sources:roleSources.slice(0,500),sourceCount:roleSources.length,selected:roleChoices,orgUnits:snapshot.orgUnits??[]},
  detailReview:{sources:membershipSources(members).slice(0,500),sourceCount:membershipSources(members).length,selected:detailChoices,guardianOptions:[...options.values()],guardianMatchCount:guardianMatches.length,guardianQuery},
  summary:{...prepared.summary,
  ...(contactsOnly?{contactCoverage:{withEmail,withoutEmail:includedRows.length-withEmail,withMultiple,personAddresses,
   distinctAddresses:mailboxUse.size,sharedAddresses:[...mailboxUse.values()].filter(count=>count>1).length}}:{}),
  unresolvedAssignments:rows.reduce((n,r)=>n+r.unresolvedAssignments.length,0),playerRows:players.length,uniquePassNumbers:new Set(players.map(p=>p.passNumber)).size,
  newPeople:rows.filter(r=>r.identity==="new").length,existingPeople:rows.filter(r=>r.identity==="existing").length,
  identityConflicts:rows.filter(r=>r.identity==="review").length,reviewPeople:rows.filter(r=>r.reasons.length).length,
  missingContact:rows.filter(r=>!r.hasContact).length},
  rows:pageRows,page:currentPage,pages,pageSize,
  unresolvedPlayers:prepared.unresolvedPlayers.slice(0,50),unresolvedPlayerCount:prepared.unresolvedPlayers.length,
  teamReview:prepared.teamReview,
  requiresReview:sourceReview?includedRows.length===0:prepared.unresolvedPlayers.length>0||rows.some(r=>r.reasons.length>0),executionReady:false as const};
 const contactGuardians=contactsOnly?new Map(directory.map(m=>[m.personId,m.guardians] as const)):undefined;
 return {preview,source:{prepared,detailChoices,roleChoices,contactMode,sourceReview,contactGuardians}};
}
/** Only this projection is safe to return from a preview action. */
export async function previewClubcornerUpload(...args:Parameters<typeof inspectClubcornerUpload>){
 return (await inspectClubcornerUpload(...args)).preview;
}
export type ClubcornerUploadPreview=Awaited<ReturnType<typeof previewClubcornerUpload>>&{executionAvailable?:boolean};



