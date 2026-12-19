import type {buildParsedClubcornerPreview} from "./preview";
export type ClubcornerTeamChoice={kind:"player"|"trainer"|"staff";source:string;teamSeasonId:string};
type Preview=ReturnType<typeof buildParsedClubcornerPreview>;
type Target={id:string;name:string};
const key=(kind:string,source:string)=>JSON.stringify([kind,source]);
const supported=(value:string):value is ClubcornerTeamChoice["kind"]=>["player","trainer","staff"].includes(value);
// The same team label may be used by two leagues. Keep the league in the
// review key even if the team field is blank. Never replace a matched SFV ID.
function reviewSource(entry:Preview["entries"][number],issue:{kind:string;source:string}){
 const group=issue.kind==="trainer"?entry.member.trainer:issue.kind==="staff"?entry.member.staff:null;
 const league=group?.league?.trim();
 if(!league)return {source:issue.source,label:issue.source};
 return {source:JSON.stringify([issue.source,league]),label:[issue.source,league].filter(Boolean).join(" · ")};
}
/** Explicit review choices resolve only unresolved source labels/IDs. Canonical
 * SFV matches cannot be overwritten through this import review mechanism.
 * No preference, external mapping, membership or permission is persisted.
 */
export function applyClubcornerTeamChoices(preview:Preview,raw:unknown,targets:readonly Target[]){
 const catalog=new Map<string,{kind:ClubcornerTeamChoice["kind"];source:string;label:string;people:Set<string>}>();
 for(const entry of preview.entries)for(const issue of entry.unresolved){
  const review=reviewSource(entry,issue);
  if(!supported(issue.kind)||!review.source.trim())continue;
  const names=issue.kind==="player"?[...new Set(entry.playerRows.filter(p=>p.teamId===issue.source).map(p=>p.team).filter(Boolean))]:[];
  const label=names.length?names.join(" / ")+" ("+issue.source+")":review.label;
  const id=key(issue.kind,review.source),item=catalog.get(id)??{kind:issue.kind,source:review.source,label,people:new Set<string>()};
  item.people.add(entry.member.personId);catalog.set(id,item);
 }
 if(!Array.isArray(raw)||raw.length>500)throw Error("Invalid Clubcorner team choices");
 const available=new Set(targets.map(t=>t.id)),choices=new Map<string,ClubcornerTeamChoice>();
 for(const value of raw){
  if(!value||typeof value!=="object"||typeof value.kind!=="string"||!supported(value.kind)||typeof value.source!=="string"||!value.source.trim()||value.source.length>500||value.source.includes("\0")||typeof value.teamSeasonId!=="string"||!available.has(value.teamSeasonId))throw Error("Invalid Clubcorner team choices");
  const id=key(value.kind,value.source);
  if(!catalog.has(id))throw Error("Stale Clubcorner team choice");
  if(choices.has(id))throw Error("Duplicate Clubcorner team choice");
  choices.set(id,{kind:value.kind,source:value.source,teamSeasonId:value.teamSeasonId});
 }
 const entries=preview.entries.map(entry=>{
  const assignments=[...entry.assignments],unresolved:typeof entry.unresolved=[];
  for(const issue of entry.unresolved){
   const choice=choices.get(key(issue.kind,reviewSource(entry,issue).source));
   if(!choice){unresolved.push(issue);continue;}
   const sourceRole=choice.kind==="staff"?entry.member.staff.function:"";
   if(!assignments.some(a=>a.kind===choice.kind&&a.targetId===choice.teamSeasonId&&a.sourceRole===sourceRole))assignments.push({kind:choice.kind,targetId:choice.teamSeasonId,sourceRole});
  }
  return {...entry,assignments,unresolved};
 });
 const summary={...preview.summary,unresolvedAssignments:entries.reduce((n,e)=>n+e.unresolved.length,0)};
 return {...preview,entries,summary,
  requiresReview:summary.unresolvedPlayers>0||summary.unresolvedAssignments>0||summary.missingContact>0,
  teamReview:{options:[...targets],sourceCount:catalog.size,sources:[...catalog.values()].slice(0,500).map(v=>({kind:v.kind,source:v.source,label:v.label,affectedPeople:v.people.size})),selected:[...choices.values()]},executionReady:false as const};
}


