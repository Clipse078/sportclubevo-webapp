import {describe,it,expect,vi} from "vitest";
import {previewClubcornerUpload,type UploadSnapshot} from "../upload-preview";
import {memberHeaders,playerHeaders} from "../parse-exports";
const csv=(headers:string[],rows:Record<number,string>[])=>new TextEncoder().encode(headers.join(";")+"\n"+rows.map(values=>headers.map((_,i)=>'"'+(values[i]??"").replaceAll('"','""')+'"').join(";")).join("\n"));
const member=(id="001",extra:Record<number,string>={})=>({0:"Example",2:"Synthetic",4:id,11:"private@example.invalid",24:"01.01.2000",25:"x",27:"F2",...extra});
const player=(extra:Record<number,string>={})=>({0:"Example",2:"Synthetic",23:"2000-01-01",24:"00042",26:"excluded-sensitive-value",39:"10",40:"F2a",...extra});
const files=(members=[member()],players=[player()])=>({members:csv(memberHeaders,members),players:csv(playerHeaders,players)});
const snapshot=():UploadSnapshot=>({tenantId:"tenant-a",apiSeasonId:2027,
 teams:[{id:"season-team",teamId:"team",tenantId:"tenant-a",displayName:"F2",name:"Synthetic F2",shortName:"F2",seasonName:"2026/27"}],
 mappings:[{tenantId:"tenant-a",provider:"SFV",providerIsActive:true,teamId:"team",teamSeasonId:"season-team",externalTeamId:10,externalSeasonId:2027,providerTeamName:"F2a"}],people:[]});
const dependencies=(value=snapshot())=>({authorize:vi.fn(async()=>({tenantId:"tenant-a"})),loadSnapshot:vi.fn(async()=>value)});
describe("authenticated Clubcorner upload preview",()=>{
 it("denies access before opening files or loading a snapshot",async()=>{
  const read=vi.fn(async()=>files()),load=vi.fn(async()=>snapshot());
  await expect(previewClubcornerUpload("tenant-a",read,1,{authorize:async()=>null,loadSnapshot:load})).rejects.toThrow(/denied/);
  await expect(previewClubcornerUpload("other",read,1,{authorize:async()=>({tenantId:"tenant-a"}),loadSnapshot:load})).rejects.toThrow(/denied/);
  expect(read).not.toHaveBeenCalled();expect(load).not.toHaveBeenCalled();
 });
 it("maps only the current tenant's exact active SFV seasonal mapping",async()=>{
  const d=dependencies();const result=await previewClubcornerUpload("tenant-a",async()=>files(),1,d);
  expect(d.loadSnapshot).toHaveBeenCalledWith("tenant-a");expect(result.rows[0].teams).toEqual([{kind:"player",name:"F2"}]);
  expect(result.summary).toMatchObject({members:1,playerRows:1,uniquePassNumbers:1,newPeople:1,matchedPlayers:1});expect(result.executionReady).toBe(false);
 });
 it("never falls back to names when an external ID has a stale foreign disabled or unlinked mapping",async()=>{
  for(const patch of [{tenantId:"other"},{externalSeasonId:2026},{providerIsActive:false},{teamId:"other"},{teamSeasonId:null},{provider:"OTHER"}]){
   const s=snapshot();s.mappings=[{...s.mappings[0],...patch}];const result=await previewClubcornerUpload("tenant-a",async()=>files(),1,dependencies(s));
   expect(result.rows[0].teams).toEqual([]);expect(result.requiresReview).toBe(true);
  }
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
it("accepts explicit unresolved team choices and rejects foreign targets before projection",async()=>{
 const s=snapshot();s.mappings=[];const selection=[{kind:"player",source:"10",teamSeasonId:"season-team"}];
 const result=await previewClubcornerUpload("tenant-a",async()=>({...files(),teamChoices:selection}),1,dependencies(s));
 expect(result.rows[0].teams).toEqual([{kind:"player",name:"F2"}]);expect(result.summary.unresolvedAssignments).toBe(0);expect(result.teamReview.selected).toEqual(selection);expect(result.executionReady).toBe(false);
 await expect(previewClubcornerUpload("tenant-a",async()=>({...files(),teamChoices:[{...selection[0],teamSeasonId:"foreign"}]}),1,dependencies(s))).rejects.toThrow(/Invalid/);
});
