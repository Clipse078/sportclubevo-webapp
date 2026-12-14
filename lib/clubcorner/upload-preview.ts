import {parseClubcornerMembers,parseClubcornerPlayers} from "./parse-exports";
import {buildParsedClubcornerPreview} from "./preview";
import {applyClubcornerTeamChoices} from "./review-team-choices";
import {resolveExisting} from "./resolve-existing";
import {CLUBCORNER_UPLOAD_LIMIT} from "./upload-contract";
export type UploadSnapshot={
 tenantId:string;apiSeasonId:number;
 teams:readonly {id:string;teamId:string;tenantId:string;displayName:string;name:string;shortName:string|null;seasonName:string}[];
 mappings:readonly {tenantId:string;provider:string;providerIsActive:boolean;teamId:string;teamSeasonId:string|null;externalTeamId:number;externalSeasonId:number;providerTeamName:string|null}[];
 people:readonly {id:string;firstName:string;lastName:string;birthDate:string;imageUrl:string|null}[];
};
export type ClubcornerUploadFiles={members:Uint8Array;players:Uint8Array;teamChoices?:unknown};
export type UploadPreviewDependencies={
 authorize:()=>Promise<{tenantId:string}|null>;
 loadSnapshot:(tenantId:string)=>Promise<UploadSnapshot>;
};
/** Authenticates before opening either file. Read-only, bounded and private. */
export async function previewClubcornerUpload(expectedTenantId:string,readFiles:()=>Promise<ClubcornerUploadFiles>,page:number,dependencies:UploadPreviewDependencies){
 const access=await dependencies.authorize();
 if(!access||access.tenantId!==expectedTenantId)throw Error("Clubcorner access denied");
 const files=await readFiles();
 if(!(files.members instanceof Uint8Array)||!(files.players instanceof Uint8Array)||!files.members.length||!files.players.length||files.members.length+files.players.length>CLUBCORNER_UPLOAD_LIMIT)throw Error("Invalid Clubcorner upload size");
 const members=parseClubcornerMembers(files.members),players=parseClubcornerPlayers(files.players);
 if(!members.length||members.length>2000||players.length>12000)throw Error("Invalid Clubcorner record count");
 const snapshot=await dependencies.loadSnapshot(access.tenantId);
 if(snapshot.tenantId!==access.tenantId)throw Error("Clubcorner snapshot scope mismatch");
 const teams=snapshot.teams.filter(t=>t.tenantId===access.tenantId).map(team=>{
  const mappings=snapshot.mappings.filter(m=>m.tenantId===access.tenantId&&m.provider==="SFV"&&m.providerIsActive&&m.externalSeasonId===snapshot.apiSeasonId&&m.teamId===team.teamId&&m.teamSeasonId===team.id);
  return {id:team.id,externalIds:mappings.map(m=>String(m.externalTeamId)),aliases:[team.name,team.shortName??"",team.displayName,...mappings.map(m=>m.providerTeamName??"")]};
 });
 const base=buildParsedClubcornerPreview({members,players,teams,functions:[]});
 const targets=snapshot.teams.filter(t=>t.tenantId===access.tenantId).map(t=>({id:t.id,name:t.displayName+" · "+t.seasonName}));
 const prepared=applyClubcornerTeamChoices(base,files.teamChoices??[],targets);
 // Until a distinct Clubcorner source namespace is configured, only propose
 // name/DOB matches. The SFV API clubId is NOT the Clubcorner club number.
 const identityPlans=resolveExisting(members,snapshot.people);
 const people=new Map(snapshot.people.map(p=>[p.id,p]));
 const nameKey=(p:{firstName:string;lastName:string})=>JSON.stringify([p.firstName,p.lastName].map(v=>v.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase()));
 const existingNames=new Set(snapshot.people.map(nameKey));
 const email=(value:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
 const rows=prepared.entries.map((entry,i)=>{
  const m=entry.member,proposed=identityPlans[i];
  const identity=proposed.action==="create"&&existingNames.has(nameKey(m))?{action:"review" as const,reason:"existing-name-needs-review"}:proposed;
  const contacts=[m.email,m.businessEmail,...m.guardians.map(g=>g.email)].filter(Boolean);
  const reasons=[...entry.unresolved.map(u=>u.kind+":"+u.reason)];
  if(identity.action==="review")reasons.push("identity:"+identity.reason);
  if(!contacts.some(email))reasons.push("missing-contact");
  if(contacts.some(e=>!email(e)))reasons.push("invalid-email");
  if(m.trainer.active||m.staff.active)reasons.push("staff-role-review");
  if(m.referee.active||m.miniReferee.active)reasons.push("referee-role-review");
  if(m.membership.active||m.membership.type)reasons.push("membership-review");
  if(m.guardians.length)reasons.push("guardian-review");
  const existing=identity.action==="match"?people.get(identity.targetId):undefined;
  return {personId:m.personId,firstName:m.firstName,lastName:m.lastName,imageUrl:existing?.imageUrl??null,
   identity:identity.action==="create"?"new" as const:identity.action==="match"?"existing" as const:"review" as const,
   hasContact:contacts.some(email),guardianCount:m.guardians.length,unresolvedAssignments:entry.unresolved,
   teams:entry.assignments.filter(a=>a.kind!=="functionary").map(a=>({kind:a.kind,name:snapshot.teams.find(t=>t.id===a.targetId)?.displayName??""})),
   reasons:[...new Set(reasons)]};
 });
 const pageSize=50,pages=Math.max(1,Math.ceil(rows.length/pageSize));
 const currentPage=Math.min(pages,Math.max(1,Number.isFinite(page)?Math.trunc(page):1));
 return {summary:{...prepared.summary,playerRows:players.length,uniquePassNumbers:new Set(players.map(p=>p.passNumber)).size,
  newPeople:rows.filter(r=>r.identity==="new").length,existingPeople:rows.filter(r=>r.identity==="existing").length,
  identityConflicts:rows.filter(r=>r.identity==="review").length,reviewPeople:rows.filter(r=>r.reasons.length).length,
  missingContact:rows.filter(r=>!r.hasContact).length},
  rows:rows.slice((currentPage-1)*pageSize,currentPage*pageSize),page:currentPage,pages,pageSize,
  unresolvedPlayers:prepared.unresolvedPlayers.slice(0,50),unresolvedPlayerCount:prepared.unresolvedPlayers.length,
  teamReview:prepared.teamReview,
  requiresReview:prepared.unresolvedPlayers.length>0||rows.some(r=>r.reasons.length>0),executionReady:false as const};
}
export type ClubcornerUploadPreview=Awaited<ReturnType<typeof previewClubcornerUpload>>;



