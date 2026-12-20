import type {inspectClubcornerUpload} from "./upload-preview";
import type {ClubcornerGraphInput,ClubcornerGraphEntry} from "./persist-member-graph";
import {distinctClubcornerContactSources,clubcornerContactEmails,changesArchivedConsentMailbox} from "./contact-snapshot";
import {indexMemberRoles} from "./review-role-choices";
type Source=Awaited<ReturnType<typeof inspectClubcornerUpload>>["source"];
/** Server-only graph construction. Never accept a graph or actor from a client. */
export function buildReviewedClubcornerGraph(source:Source):ClubcornerGraphInput{
 if(source.prepared.unresolvedPlayers.length&&!source.sourceReview)throw Error("Unresolved Clubcorner review");
 const rolesFor=indexMemberRoles(source.roleChoices);
 const held=new Set(source.sourceReview?.heldPeople.map(p=>p.personId)??[]);
 const dates=new Map(source.detailChoices.membershipStarts.map(c=>[c.personId,c.startsAt]));
 const entries:ClubcornerGraphEntry[]=source.prepared.entries.filter(entry=>!held.has(entry.member.personId)).map(entry=>{
  const roles=rolesFor(entry.member);
  if(roles.unresolved.length||entry.unresolved.some(i=>i.kind!=="functionary"||!roles.choices.some(c=>c.kind==="functionary")))throw Error("Unresolved Clubcorner review");
  const passes=[...new Set(entry.playerRows.map(p=>p.passNumber))];
  if(passes.length>1)throw Error("Unresolved Clubcorner review");
  const staff:ClubcornerGraphEntry["staff"]=entry.assignments.flatMap(assignment=>{
   if(assignment.kind!=="trainer"&&assignment.kind!=="staff")return [];
   const choice=roles.choices.find(c=>c.kind===assignment.kind);
   if(!choice||!("role" in choice))throw Error("Unresolved Clubcorner review");
   return [{kind:assignment.kind,teamSeasonId:assignment.targetId,role:choice.role}];
  });
  const functions:ClubcornerGraphEntry["functions"]=roles.choices.flatMap(choice=>"functionKey" in choice?[{kind:choice.kind,orgUnitId:choice.orgUnitId,functionKey:choice.functionKey}]:[]);
  const archivedGuardians=source.contactGuardians?.get(entry.member.personId);
  if(source.contactGuardians!==undefined&&[
   ...clubcornerContactEmails({...entry.member,guardians:archivedGuardians??entry.member.guardians}),
   ...entry.playerRows.flatMap(clubcornerContactEmails)
  ].some(changesArchivedConsentMailbox))throw Error("Unresolved Clubcorner review");
  return {...(archivedGuardians?.length?{archivedGuardians}:{}),contactSources:distinctClubcornerContactSources(entry.playerRows),member:{...entry.member,membership:{...entry.member.membership,since:dates.get(entry.member.personId)??entry.member.membership.since}},
   passNumber:passes[0]??null,players:[...new Set(entry.assignments.filter(a=>a.kind==="player").map(a=>a.targetId))],staff,functions,
   guardianResolutions:source.detailChoices.guardians.filter(g=>g.personId===entry.member.personId).map(g=>({slot:g.slot,guardianPersonId:g.guardianPersonId}))};
 });
 const usedGuardians=new Set(entries.flatMap(e=>e.guardianResolutions.map(g=>g.guardianPersonId)));
 return {entries,...(source.contactGuardians!==undefined?{contactReviewOnly:true as const}:{}),...(source.sourceReview?{sourceReview:source.sourceReview}:{}),contactMode:source.contactMode??"new-only",membershipTypes:source.detailChoices.membershipTypes,newGuardians:(source.detailChoices.newGuardians??[]).filter(g=>usedGuardians.has('draft:'+JSON.stringify([g.personId,g.slot])))};
}
