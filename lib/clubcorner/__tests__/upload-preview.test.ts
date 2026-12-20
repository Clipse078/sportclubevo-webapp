import {buildReviewedClubcornerGraph} from "../build-reviewed-graph";
import {guardianContactSuggestions} from "../guardian-email-suggestions";
import {describe,it,expect,vi} from "vitest";
import {inspectClubcornerUpload,previewClubcornerUpload,type UploadSnapshot} from "../upload-preview";
import {memberHeaders,playerHeaders} from "../parse-exports";
const csv=(headers:string[],rows:Record<number,string>[])=>new TextEncoder().encode(headers.join(";")+"\n"+rows.map(values=>headers.map((_,i)=>'"'+(values[i]??"").replaceAll('"','""')+'"').join(";")).join("\n"));
const member=(id="001",extra:Record<number,string>={})=>({0:"Example",2:"Synthetic",4:id,11:"private@example.invalid",24:"01.01.2000",25:"x",27:"F2",...extra});
const player=(extra:Record<number,string>={})=>({0:"Example",2:"Synthetic",23:"2000-01-01",24:"00042",26:"excluded-sensitive-value",39:"10",40:"F2a",...extra});
const files=(members=[member()],players=[player()])=>({members:csv(memberHeaders,members),players:csv(playerHeaders,players)});
const snapshot=():UploadSnapshot=>({tenantId:"tenant-a",
 teams:[{id:"season-team",teamId:"team",tenantId:"tenant-a",displayName:"F2",name:"Synthetic F2",shortName:"F2",seasonName:"2026/27"}],
 people:[]});
const dependencies=(value=snapshot())=>({authorize:vi.fn(async()=>({tenantId:"tenant-a"})),loadSnapshot:vi.fn(async()=>value)});
describe("authenticated Clubcorner upload preview",()=>{
 it("keeps all active source roles on unresolved records without inventing assignments",async()=>{
  const data=files([member("001",{33:"x",34:"Unknown",36:"x",42:"x",47:"x"})]);
  const result=await previewClubcornerUpload("tenant-a",async()=>data,1,dependencies());
  expect(result.rows[0].sourceRoles).toEqual(["SPIELER","TRAINER","STAFF","SCHIEDSRICHTER","MITGLIED"]);
  expect(result.rows[0].roles).toHaveLength(0);
  expect(result.requiresReview).toBe(true);
 });
 it("denies access before opening files or loading a snapshot",async()=>{
  const read=vi.fn(async()=>files()),load=vi.fn(async()=>snapshot());
  await expect(previewClubcornerUpload("tenant-a",read,1,{authorize:async()=>null,loadSnapshot:load})).rejects.toThrow(/denied/);
  await expect(previewClubcornerUpload("other",read,1,{authorize:async()=>({tenantId:"tenant-a"}),loadSnapshot:load})).rejects.toThrow(/denied/);
  expect(read).not.toHaveBeenCalled();expect(load).not.toHaveBeenCalled();
 });
 it("requires an explicit SCE choice even if the source team ID or its name looks familiar",async()=>{
  const d=dependencies(),result=await previewClubcornerUpload("tenant-a",async()=>files([member()],[player({40:"F2"})]),1,d);
  expect(d.loadSnapshot).toHaveBeenCalledWith("tenant-a");
  expect(result.rows[0].teams).toEqual([]);
  expect(result.summary).toMatchObject({members:1,playerRows:1,uniquePassNumbers:1,newPeople:1,matchedPlayers:1,unresolvedAssignments:1});
  expect(result.requiresReview).toBe(true);
 });
 it("preserves contact variants without requiring or creating roles, teams, membership or guardian links",async()=>{
  const data=files([member("001",{12:"work@example.invalid",13:"parent@example.invalid",33:"x",34:"Unknown",47:"x"}),
   member("002",{0:"NoEmail",11:""})],[player({10:"second@example.invalid",13:"secondparent@example.invalid"})]);
  const options={...data,selection:"contacts",holdUnresolved:true};
  const {preview,source}=await inspectClubcornerUpload("tenant-a",async()=>options,1,dependencies({...snapshot(),teams:[]}));
  expect(preview.holdReview.includedPeople).toBe(2);
  expect(preview.summary.missingContact).toBe(1);
  expect(preview.teamReview.sources).toEqual([]);
  expect(preview.rows[0].sourceRoles).toContain("TRAINER");
  const {entries}=buildReviewedClubcornerGraph(source);
  expect(entries[0]).toMatchObject({players:[],staff:[],functions:[],guardianResolutions:[],
   member:{email:"private@example.invalid",businessEmail:"work@example.invalid",membership:{active:false},guardians:[]},
   archivedGuardians:[{email:"parent@example.invalid"}],
   contactSources:[{emails:{private:"second@example.invalid"},guardians:[{email:"secondparent@example.invalid"}]}]});
  await expect(inspectClubcornerUpload("tenant-a",async()=>({...options,holdUnresolved:false}),1,dependencies())).rejects.toThrow(/hold review/);
  await expect(inspectClubcornerUpload("tenant-a",async()=>({...options,teamChoices:[{kind:"player",source:"10",teamSeasonId:"season-team"}]}),1,dependencies())).rejects.toThrow(/Stale/);
 });
 it("counts addresses per included subject across registrations and pages without disclosing mailboxes",async()=>{
  const members=[member("001",{11:"home@example.invalid",12:"home@EXAMPLE.invalid",13:"family@example.invalid"}),
   ...Array.from({length:49},(_,i)=>member(String(100+i),{0:"Empty"+i,11:""})),
   member("002",{0:"Sibling",11:"family@example.invalid"}),member("003",{0:"Uncertain",11:"held@example.invalid"})];
  const data=files(members,[...["a","b","c"].map((label,i)=>player({10:"home@example.invalid",11:"office@example.invalid",12:"family@EXAMPLE.invalid",13:"second@example.invalid",39:String(10+i),40:"F2"+label})),
   player({0:"Unknown",24:"777",10:"unknown@example.invalid"})]);
  const d=dependencies({...snapshot(),people:[{id:"old",firstName:"Synthetic",lastName:"Uncertain",birthDate:"1998-02-01",imageUrl:null}]});
  for(const page of [1,2]){
   const preview=await previewClubcornerUpload("tenant-a",async()=>({...data,selection:"contacts",holdUnresolved:true}),page,d);
   expect(preview.holdReview).toMatchObject({heldPeople:1,heldPlayers:1,includedPeople:51});
   expect(preview.summary.contactCoverage).toEqual({withEmail:2,withoutEmail:49,withMultiple:1,personAddresses:5,distinctAddresses:4,sharedAddresses:1});
   expect(JSON.stringify(preview)).not.toContain("@");
   expect(preview.executionReady).toBe(false);
  }
  expect((await previewClubcornerUpload("tenant-a",async()=>data,1,d)).summary.contactCoverage).toBeUndefined();
 });
 it("holds malformed member and registration addresses rather than counting rejected consent mailboxes",async()=>{
  const data=files([member("001",{0:"Malformed",11:"valid@example..invalid"}),
   member("002",{0:"SecondAddress",11:"valid@example.invalid"}),
   member("003",{0:"Good",11:"parent@EXAMPLE.invalid",12:"parent@example.invalid"}),
   member("004",{0:"Missing",11:""})],[player({0:"SecondAddress",12:"parent@example..invalid"})]);
  const {preview,source}=await inspectClubcornerUpload("tenant-a",async()=>({...data,selection:"contacts",holdUnresolved:true}),1,dependencies());
  expect(preview.holdReview).toMatchObject({heldPeople:2,heldPlayers:0,includedPeople:2});
  expect(preview.rows.find(row=>row.personId==="001")?.reasons).toContain("invalid-email");
  expect(preview.rows.find(row=>row.personId==="002")?.reasons).toContain("invalid-email");
  expect(preview.summary.contactCoverage).toEqual({withEmail:1,withoutEmail:1,withMultiple:0,personAddresses:1,distinctAddresses:1,sharedAddresses:0});
  expect(buildReviewedClubcornerGraph(source)).toMatchObject({contactReviewOnly:true,entries:[expect.any(Object),expect.any(Object)]});
  expect(JSON.stringify(preview)).not.toContain("@");
  expect(preview.executionReady).toBe(false);
 });
 it("holds source mailboxes whose exact delivery identity would change in the version-one archive",async()=>{
  const composed="é@example.invalid",decomposed="e\u0301@example.invalid";
  const data=files([
   member("001",{0:"MemberVariant",11:composed,12:decomposed}),
   member("002",{0:"PlayerVariant",11:"shared@example.invalid"}),
   member("003",{0:"Independent",11:composed,12:"é@EXAMPLE.invalid"}),
   member("004",{0:"Sibling",11:"shared@example.invalid"}),
  ],[player({0:"PlayerVariant",24:"002",12:decomposed})]);
  const {preview,source}=await inspectClubcornerUpload("tenant-a",async()=>({...data,selection:"contacts",holdUnresolved:true}),1,dependencies({...snapshot(),teams:[]}));
  expect(preview.holdReview).toMatchObject({heldPeople:2,includedPeople:2,heldPlayers:0});
  for(const row of preview.rows.filter(row=>["001","002"].includes(row.personId)))expect(row.reasons).toContain("contact-data-review");
  expect(preview.summary.contactCoverage).toEqual({withEmail:2,withoutEmail:0,withMultiple:0,personAddresses:2,distinctAddresses:2,sharedAddresses:0});
  expect(buildReviewedClubcornerGraph(source).entries.map(e=>e.member.personId)).toEqual(["003","004"]);
  expect(JSON.stringify(preview)).not.toContain("@");
  expect(preview.executionReady).toBe(false);
  expect(source.sourceReview).toBeDefined();
  expect(()=>buildReviewedClubcornerGraph({...source,sourceReview:{...source.sourceReview!,heldPeople:[]}})).toThrow(/Unresolved Clubcorner review/);
 });
 it("preserves ambiguous team aliases instead of picking one",async()=>{
  const s=snapshot();s.teams=[...s.teams,{...s.teams[0],id:"second-season-team",teamId:"second-team"}];
  const result=await previewClubcornerUpload("tenant-a",async()=>files([member("001",{33:"x",34:"F2"})]),1,dependencies(s));
  expect(result.rows[0].reasons).toContain("trainer:ambiguous");
 });
 it("projects only authorised row fields without raw contacts birthdates or AHV",async()=>{
  const result=await previewClubcornerUpload("tenant-a",async()=>files([member("001",{13:"guardian@example.invalid",21:"Private Guardian Name"})]),1,dependencies());
  const raw=JSON.stringify(result);for(const text of ["private@example.invalid","guardian@example.invalid","Private Guardian Name","excluded-sensitive-value","2000-01-01","01.01.2000"])expect(raw).not.toContain(text);
  expect(result.rows[0].guardianCount).toBe(1);expect(result.rows[0].reasons).toContain("guardian-review");
 });
 it("proposes existing people conservatively and flags same-name unknown-birthdate records",async()=>{
  const s=snapshot();s.people=[{id:"existing",firstName:"Synthetic",lastName:"Example",birthDate:"2000-01-01",imageUrl:"/authorised-photo.png"}];
  const existing=await previewClubcornerUpload("tenant-a",async()=>files(),1,dependencies(s));expect(existing.rows[0].identity).toBe("existing");expect(existing.rows[0].imageUrl).toBe("/authorised-photo.png");
  s.people[0].birthDate="";const review=await previewClubcornerUpload("tenant-a",async()=>files(),1,dependencies(s));expect(review.rows[0].identity).toBe("review");expect(review.rows[0].imageUrl).toBeNull();
 });
 it("bounds response pages and reports unmatched supplementary registrations",async()=>{
  const rows=Array.from({length:121},(_,i)=>member(String(i),{0:"Example "+i}));
  const result=await previewClubcornerUpload("tenant-a",async()=>files(rows,[player({0:"Unmatched"})]),99,dependencies());
  expect(result.page).toBe(3);expect(result.pages).toBe(3);expect(result.rows).toHaveLength(21);expect(result.summary.members).toBe(121);expect(result.unresolvedPlayerCount).toBe(1);expect(result.requiresReview).toBe(true);
 });
 it("rejects oversized invalid empty and out-of-scope snapshots without source retention",async()=>{
  const d=dependencies();await expect(previewClubcornerUpload("tenant-a",async()=>({members:new Uint8Array(750001),players:new Uint8Array(1)}),1,d)).rejects.toThrow(/size/);expect(d.loadSnapshot).not.toHaveBeenCalled();
  await expect(previewClubcornerUpload("tenant-a",async()=>({members:new Uint8Array(),players:new Uint8Array(1)}),1,d)).rejects.toThrow();
  const s=snapshot();s.tenantId="other";await expect(previewClubcornerUpload("tenant-a",async()=>files(),1,dependencies(s))).rejects.toThrow(/scope/);
 });
 it("validates contact syntax without interpreting guardian details as consent evidence",async()=>{
  const result=await previewClubcornerUpload("tenant-a",async()=>files([member("001",{11:"invalid-address",13:"guardian@example.invalid"})]),1,dependencies());
  expect(result.rows[0].hasContact).toBe(true);expect(result.rows[0].reasons).toContain("invalid-email");expect(result.rows[0].reasons).toContain("guardian-review");expect(result.executionReady).toBe(false);
 });
});
it("counts a Kinderfussball squad once per player across reviewed SFV tournament groups",async()=>{
 const groups=["F2a","F2b","F2c"];
 const members=Array.from({length:14},(_,i)=>member(String(i+1),{2:"Child"+i}));
 const players=members.flatMap((_,i)=>groups.map((team,j)=>player({
  2:"Child"+i,24:String(100+i),39:String(10+j),40:team,
 })));
 const data=files(members,players),s=snapshot();
 const baseline=await previewClubcornerUpload("tenant-a",async()=>data,1,dependencies(s));
 expect(baseline.teamReview.sources.map(({label,affectedPeople})=>[label,affectedPeople])).toEqual([
  ["F2a (10)",14],["F2b (11)",14],["F2c (12)",14],
 ]);
 const choices=baseline.teamReview.sources.map(({kind,source})=>({kind,source,teamSeasonId:"season-team"}));
 const review=(teamChoices:typeof choices)=>inspectClubcornerUpload("tenant-a",async()=>({...data,teamChoices}),1,dependencies(s));
 const partial=await review(choices.slice(0,2));
 expect(partial.preview.summary.unresolvedAssignments).toBe(14);
 expect(()=>buildReviewedClubcornerGraph(partial.source)).toThrow(/Unresolved/);
 const {preview,source}=await review(choices);
 expect(preview.rows).toHaveLength(14);
 expect(preview.summary.unresolvedAssignments).toBe(0);
 for(const row of preview.rows)expect(row.teams).toEqual([{kind:"player",name:"F2"}]);
 const {entries}=buildReviewedClubcornerGraph(source);
 expect(entries).toHaveLength(14);
 expect(new Set(entries.map(e=>e.passNumber)).size).toBe(14);
 for(const entry of entries)expect(entry.players).toEqual(["season-team"]);
 // The same club team has a different team-season ID next year.
 s.teams=[{...s.teams[0],id:"next-f2",seasonName:"2027/28"}];
 await expect(review(choices)).rejects.toThrow(/Invalid/);
 const next=await review(choices.map(c=>({...c,teamSeasonId:"next-f2"})));
 expect(next.preview.teamReview.options).toEqual([{id:"next-f2",name:"F2 · 2027/28"}]);
 for(const entry of buildReviewedClubcornerGraph(next.source).entries)expect(entry.players).toEqual(["next-f2"]);
});

it("accepts explicit unresolved team choices and rejects foreign targets before projection",async()=>{
 const s=snapshot();const selection=[{kind:"player",source:"10",teamSeasonId:"season-team"}];
 const result=await previewClubcornerUpload("tenant-a",async()=>({...files(),teamChoices:selection}),1,dependencies(s));
 expect(result.rows[0].teams).toEqual([{kind:"player",name:"F2"}]);expect(result.summary.unresolvedAssignments).toBe(0);expect(result.teamReview.selected).toEqual(selection);expect(result.executionReady).toBe(false);
 await expect(previewClubcornerUpload("tenant-a",async()=>({...files(),teamChoices:[{...selection[0],teamSeasonId:"foreign"}]}),1,dependencies(s))).rejects.toThrow(/Invalid/);
});

it("reviews explicit memberships and guardian links without replacing existing records",async()=>{
 const s=snapshot();s.people=[{id:"child",firstName:"Synthetic",lastName:"Example",birthDate:"2000-01-01",imageUrl:null},{id:"parent",firstName:"Synthetic",lastName:"Parent",birthDate:"1970-01-01",imageUrl:null}];
 s.memberships=[{id:"membership",personId:"child",membershipType:"PASSIVE_MEMBER",status:"ACTIVE",startsAt:"2020-08-01"}];
 s.guardianLinks=[{childPersonId:"child",guardianPersonId:"parent",relationshipType:"LEGAL_GUARDIAN",isPrimary:false}];
 const input=files([member("001",{47:"x",48:"Supporter",49:"01.08.2020",23:"Source guardian"})]);
 const choices={membershipTypes:[{source:"Supporter",target:"PASSIVE_MEMBER"}],membershipStarts:[],guardians:[{personId:"001",slot:2,guardianPersonId:"parent"}]};
 const result=await previewClubcornerUpload("tenant-a",async()=>({...input,detailChoices:choices}),1,{...dependencies(s),today:()=>"2026-12-14"});
 expect(result.rows[0].details.membership?.status).toBe("link");expect(result.rows[0].details.guardians[0]).toMatchObject({slot:2,status:"link"});
 expect(result.rows[0].reasons).not.toContain("membership-review");expect(result.rows[0].reasons).not.toContain("guardian-review");expect(result.executionReady).toBe(false);
 s.memberships[0].status="ENDED";
 const conflict=await previewClubcornerUpload("tenant-a",async()=>({...input,detailChoices:choices}),1,{...dependencies(s),today:()=>"2026-12-14"});
 expect(conflict.rows[0].details.issues).toContainEqual(expect.objectContaining({reason:"existing-membership-needs-review"}));
 expect(JSON.stringify(result)).not.toContain("Source guardian");expect(JSON.stringify(result)).not.toContain("1970-01-01");
});
it("keeps guardian candidates bounded searchable tenant scoped and independent of source mailboxes",async()=>{
 const s=snapshot();s.people=Array.from({length:130},(_,i)=>({id:"person-"+i,firstName:"Candidate",lastName:String(i).padStart(3,"0"),birthDate:"",imageUrl:null}));
 const input=files([member("001",{23:"Source private guardian"})]);
 const first=await previewClubcornerUpload("tenant-a",async()=>input,1,dependencies(s));expect(first.detailReview.guardianOptions).toHaveLength(100);expect(first.detailReview.guardianMatchCount).toBe(130);
 const selected={membershipTypes:[],membershipStarts:[],guardians:[{personId:"001",slot:2,guardianPersonId:"person-129"}]};
 const filtered=await previewClubcornerUpload("tenant-a",async()=>({...input,detailChoices:selected,guardianQuery:"Candidate 000"}),1,dependencies(s));
 expect(filtered.detailReview.guardianOptions.map(p=>p.id)).toEqual(["person-0","person-129"]);expect(filtered.detailReview.guardianMatchCount).toBe(1);
 await expect(previewClubcornerUpload("tenant-a",async()=>({...input,detailChoices:{...selected,guardians:[{...selected.guardians[0],guardianPersonId:"foreign"}]}}),1,dependencies(s))).rejects.toThrow(/Invalid/);
});

it("requires explicit independent staff and organisational choices from fresh active tenant units",async()=>{
 const s=snapshot();s.orgUnits=[{id:"unit",name:"Synthetic Board"}];
 const input=files([member("001",{33:"x",34:"F2",30:"x",31:"Committee",36:"x",37:"Ref"})]);
 const choices=[{kind:"trainer",source:"",role:"TRAINER"},{kind:"functionary",source:"Committee",orgUnitId:"unit",functionKey:"VORSTANDSMITGLIED"},{kind:"referee",source:"Ref",orgUnitId:"unit",functionKey:"SCHIEDSRICHTER"}];
 const result=await previewClubcornerUpload("tenant-a",async()=>({...input,roleChoices:choices,teamChoices:[{kind:"player",source:"10",teamSeasonId:"season-team"}]}),1,dependencies(s));
 expect(result.rows[0].roles).toHaveLength(3);expect(result.rows[0].reasons).not.toContain("staff-role-review");expect(result.rows[0].reasons).not.toContain("referee-role-review");expect(result.rows[0].unresolvedAssignments).toEqual([]);expect(result.summary.unresolvedAssignments).toBe(0);
 s.orgUnits=[];await expect(previewClubcornerUpload("tenant-a",async()=>({...input,roleChoices:choices}),1,dependencies(s))).rejects.toThrow(/Invalid/);
});
it("reviews explicit new guardian data and supports reusing one draft",async()=>{
 const s=snapshot(),input=files([member("001",{23:"Private source guardian"}),member("002",{0:"Second Child",23:"Private source guardian"})],[]);
 const draft={personId:"001",slot:2,firstName:"Explicit",lastName:"Guardian",email:"draft@example.invalid"},draftId='draft:'+JSON.stringify(["001",2]);
 const detailChoices={membershipTypes:[],membershipStarts:[],newGuardians:[draft],guardians:[{personId:"001",slot:2,guardianPersonId:draftId},{personId:"002",slot:2,guardianPersonId:draftId}]};
 const result=await previewClubcornerUpload("tenant-a",async()=>({...input,detailChoices}),1,dependencies(s));
 expect(result.rows.every(row=>!row.reasons.includes("guardian-review"))).toBe(true);expect(result.detailReview.guardianOptions).toContainEqual({id:draftId,name:"Explicit Guardian (neu)"});
 s.people=[{id:"existing",firstName:"Explicit",lastName:"Guardian",birthDate:"",imageUrl:null}];
 const conflict=await previewClubcornerUpload("tenant-a",async()=>({...input,detailChoices}),1,dependencies(s));expect(conflict.rows[0].reasons).toContain("guardian-review");expect(conflict.rows[0].details.issues).toContainEqual(expect.objectContaining({reason:"new-guardian-name-needs-review"}));
 expect(result.executionReady).toBe(false);
});
it("holds unflagged people even with a player pass and keeps all roles of a selected coach",async()=>{
 const data=files([
  member("001",{25:"",27:""}),
  member("002",{0:"Dual",33:"x",34:"F2"}),
  member("003",{0:"Player"}),
  member("004",{0:"CoachMissingTeam",25:"",33:"x",34:"Unknown"}),
 ],[player()]);
 const inspect=(selection:string,holdUnresolved=true)=>previewClubcornerUpload("tenant-a",async()=>({...data,selection,holdUnresolved}),1,dependencies());
 const full=await inspect("all");
 expect(full.holdReview.includedPeople).toBe(2);
 const active=await inspect("active");
 expect(active.holdReview.includedPeople).toBe(1);
 expect(active.rows[0].reasons).toContain("no-active-role");
 const roles=[{kind:"trainer",source:"",role:"TRAINER",personId:"002"}];
 const staff=await previewClubcornerUpload("tenant-a",async()=>({...data,roleChoices:roles,holdUnresolved:true,selection:"staff"}),1,dependencies());
 expect(staff.holdReview.includedPeople).toBe(1);
 expect(staff.rows[1].teams.map(t=>t.kind).sort()).toEqual(["player","trainer"]);
 expect(staff.rows[2].reasons).toContain("outside-staff-selection");
 expect(staff.rows[3].reasons).toContain("trainer:unmapped");
 expect((await inspect("staff")).requiresReview).toBe(true);
 await expect(inspect("staff",false)).rejects.toThrow(/hold review/);
 await expect(inspect("other")).rejects.toThrow(/hold review/);
});

it("prefills only the correct guardian slot and skips missing or conflicting addresses",()=>{
 const data=files([member("001",{13:"one@example.invalid",14:"two@example.invalid"})],
  [player({12:"ONE@example.invalid",13:"different@example.invalid"})]);
 const {emails}=guardianContactSuggestions(data.members,data.players);
 expect([...emails]).toEqual([['draft:["001",1]',"one@example.invalid"]]);
 const empty=files([member("001",{21:"Guardian"})]);
 expect(guardianContactSuggestions(empty.members,empty.players).emails.size).toBe(0);
 const second=files([member("001",{14:"two@example.invalid"})]);
 expect([...guardianContactSuggestions(second.members,second.players).emails]).toEqual([['draft:["001",2]',"two@example.invalid"]]);
});

it("keeps coach and assistant assignments independent through preview and persistence planning",async()=>{
 const data=files([member("001",{25:"",33:"x",34:"F2"}),member("002",{0:"Assistant",25:"",33:"x",34:"F2"}),member("003",{0:"Other",25:"",33:"x",34:"F2"}),member("004",{0:"Inactive",25:""})],[]);
 const first={kind:"trainer",source:"",role:"TRAINER",personId:"001"};
 const second={...first,role:"ASSISTANT",personId:"002"};
 const inspect=(roleChoices:unknown[])=>inspectClubcornerUpload("tenant-a",async()=>({...data,roleChoices,selection:"staff",holdUnresolved:true}),1,dependencies());
 const {preview,source}=await inspect([second,first]);
 expect(preview.holdReview.includedPeople).toBe(2);
 expect(preview.rows[2].reasons).toContain("staff-role-review");
 expect(buildReviewedClubcornerGraph(source).entries.map(e=>e.staff.map(r=>r.role))).toEqual([["TRAINER"],["ASSISTANT"]]);
 for(const invalid of [first,{...first,personId:"004"},{...first,personId:"missing"},{...second,role:"ADMIN"},{kind:"trainer",source:"",role:"TRAINER"}])
  await expect(inspect([first,invalid])).rejects.toThrow(/Invalid Clubcorner role choices/);
});

it("separates same-named coach teams by league and supports league-only rows",async()=>{
 const src=files([member("1",{25:"",33:"x",34:"D1",35:"Seven"}),member("2",{0:"Different",25:"",33:"x",34:"D1",35:"Nine"}),member("3",{0:"Blank",25:"",33:"x",34:"",35:"First"})],[]);
 const inspect=(teamChoices:unknown[])=>previewClubcornerUpload("tenant-a",async()=>({...src,teamChoices}),1,dependencies());
 const baseline=await inspect([]);
 expect(baseline.teamReview.sources.map(c=>c.label)).toEqual(["D1 · Seven","D1 · Nine","First"]);
 const assignment={kind:"trainer",source:baseline.teamReview.sources[0].source,teamSeasonId:"season-team"};
 const resolved=await inspect([assignment]);
 expect(resolved.rows.map(r=>r.teams.length)).toEqual([1,0,0]);
 await expect(inspect([{...assignment,source:"D1"}])).rejects.toThrow(/Stale/);
});

it("withholds both hints for a conflicting guardian identity, leaving other slots independent",()=>{
 const data=files([member("001",{13:"shared@example.invalid",21:"First Parent",14:"two@example.invalid",23:"Second Parent"})],
  [player({12:"shared@example.invalid",20:"Different Parent",22:"SECOND PARENT"})]);
 const {emails,names}=guardianContactSuggestions(data.members,data.players);
 expect([...emails]).toEqual([['draft:["001",2]',"two@example.invalid"]]);
 expect([...names]).toEqual([['draft:["001",2]',"Second Parent"]]);
});

it("rejects a group decision when multiple coaches require individual review",async()=>{
 const data=files([member("001",{33:"x",34:"F2"}),member("002",{0:"Other",33:"x",34:"F2"})],[]);
 const roleChoices=[{kind:"trainer",source:"",role:"TRAINER"}];
 await expect(inspectClubcornerUpload("tenant-a",async()=>({...data,roleChoices}),1,dependencies())).rejects.toThrow(/Invalid Clubcorner role choices/);
});
