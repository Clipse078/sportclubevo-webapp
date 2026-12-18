import {guardianDraftId,validateNewGuardianChoices} from "../plan-new-guardians";
import {it,expect,vi} from "vitest";
import {inspectClubcornerUpload} from "../upload-preview";
import {reviewClubcornerExecution} from "../review-execution";
import {buildReviewedClubcornerGraph} from "../build-reviewed-graph";
import {readClubcornerHeldRecords} from "../held-records";
import {validateClubcornerSourceReview} from "../review-holds";
import {readClubcornerUploadForm} from "../read-upload-form";
import {memberHeaders,playerHeaders} from "../parse-exports";
const csv=(headers:string[],rows:Record<number,string>[])=>new TextEncoder().encode(headers.join(";")+"\n"+rows.map(v=>headers.map((_,i)=>'"'+(v[i]??"").replaceAll('"','""')+'"').join(";")).join("\n"));
const member=(id:string,email="valid@example.invalid")=>({0:"Synthetic "+id,2:"Example",4:id,11:email,24:"2000-01-01"});
const files=(holdUnresolved?:unknown)=>({holdUnresolved,members:csv(memberHeaders,[member("ready"),member("held","")]),players:csv(playerHeaders,[{0:"Unmatched",2:"Example",23:"2000-01-01",24:"pass-held"}])});
const snapshot={tenantId:"tenant",apiSeasonId:2027,people:[],teams:[],mappings:[]};
const deps={authorize:async()=>({tenantId:"tenant",actorUserId:"actor",today:"2026-12-15"}),loadSnapshot:async()=>snapshot};
const inspect=(hold?:unknown)=>inspectClubcornerUpload("tenant",async()=>files(hold),1,deps);
it("defaults to blocking unresolved records and never silently holds them",async()=>{
 const result=await inspect();expect(result.source.sourceReview).toBeUndefined();expect(result.preview.requiresReview).toBe(true);
 expect(()=>buildReviewedClubcornerGraph(result.source)).toThrow(/Unresolved/);
});
it("explicit holding retains full source provenance and omits entire unresolved people and registrations",async()=>{
 const result=await inspect(true),graph=buildReviewedClubcornerGraph(result.source);
 expect(result.preview.requiresReview).toBe(false);expect(result.preview.holdReview).toMatchObject({includedPeople:1,includedNew:1,heldPeople:1,heldPlayers:1});
 expect(graph.entries.map(e=>e.member.personId)).toEqual(["ready"]);
 expect(graph.sourceReview).toMatchObject({sourcePeople:2,heldPeople:[{personId:"held",reasons:["missing-contact"]}],heldPlayers:[{passNumber:"pass-held",reason:"unmatched"}]});
 expect(validateClubcornerSourceReview(graph.sourceReview,["ready"])).toEqual(graph.sourceReview);
 expect(JSON.stringify(result.preview)).not.toContain("valid@example.invalid");
});
it("rejects malformed selection and empty included sets before persistence",async()=>{
 await expect(inspect("true")).rejects.toThrow(/Invalid/);
 const persist=vi.fn();const allHeld={...files(true),members:csv(memberHeaders,[member("held","")])};
 await expect(reviewClubcornerExecution("tenant",async()=>allHeld,"",{...deps,inspect:inspectClubcornerUpload,policy:()=>({enabled:true,clubNumber:"3502"}),persist})).rejects.toThrow(/Unresolved/);
 expect(persist).not.toHaveBeenCalled();
});
it("validates complete disjoint manifests and never permits held identities in the graph",async()=>{
 const manifest=(await inspect(true)).source.sourceReview!;
 for(const patch of [{membersSha256:"bad"},{sourcePeople:3},{heldPeople:[...manifest.heldPeople,...manifest.heldPeople]},{heldPlayers:[...manifest.heldPlayers,...manifest.heldPlayers]},{heldPeople:[{personId:"ready",reasons:["missing-contact"]}]}])expect(()=>validateClubcornerSourceReview({...manifest,...patch},["ready"])).toThrow(/Invalid/);
});
it("recomputes holds from fresh files and uses global counts across preview pages",async()=>{
 const many={...files(true),members:csv(memberHeaders,Array.from({length:121},(_,i)=>member(String(i),i<71?"":"valid@example.invalid")))};
 const persisted=vi.fn(async(_context,graph,confirmation)=>({digest:graph.sourceReview.membersSha256,committed:Boolean(confirmation),replayed:false,issues:[],people:graph.entries.length}));
 const d={...deps,inspect:inspectClubcornerUpload,policy:()=>({enabled:true as const,clubNumber:"3502"}),persist:persisted};
 const review=await reviewClubcornerExecution("tenant",async()=>many,"",d);
 expect(review.counts).toMatchObject({people:50,newPeople:50,heldPeople:71,heldPlayers:1});
 const changed={...many,members:csv(memberHeaders,[member("different"),member("held","")])};
 await expect(reviewClubcornerExecution("tenant",async()=>changed,review.digest,d)).rejects.toThrow(/Stale/);
 expect(persisted.mock.calls.every(c=>c[2]==="")).toBe(true);
});
it("rejects duplicate or invalid multipart hold flags before reading CSV bytes",async()=>{
 for(const values of [["true","false"],["yes"]]){
  const form=new FormData();form.set("members",new File(["synthetic"],"members.csv"));form.set("players",new File(["synthetic"],"players.csv"));for(const value of values)form.append("holdUnresolved",value);
  await expect(readClubcornerUploadForm(form)).rejects.toThrow(/Invalid Clubcorner hold/);
 }
});

// Slot 1 contains a guardian name. Only the member's own email supplies contact.
const familyMember=(id:string,email?:string)=>({...member(id,email),21:"Guardian Example"});
const draft=(personId:string)=>({personId,slot:1,firstName:"Guardian",lastName:"Parent"+personId,email:"guardian@example.invalid"});
const link=(personId:string,owner:string)=>({personId,slot:1,guardianPersonId:guardianDraftId(draft(owner))});
const sharedDetails={membershipTypes:[],membershipStarts:[],newGuardians:[draft("A"),draft("B")],
 guardians:[link("C","B"),link("B","A"),link("A","A")]};
it("holds dependents across pages when the source of a shared guardian is held, then recovers after correction",async()=>{
 const upload=(email:string)=>({...files(true),detailChoices:sharedDetails,members:csv(memberHeaders,[
  familyMember("C"),...Array.from({length:50},(_,i)=>member(String(i))),familyMember("B"),familyMember("A",email),
 ])});
 const held=await inspectClubcornerUpload("tenant",async()=>upload(""),1,deps);
 expect(held.preview.holdReview).toMatchObject({heldPeople:3,includedPeople:50});
 expect(held.preview.rows[0]).toMatchObject({personId:"C",reasons:["guardian-review"],
  details:{guardians:[{status:"review"}],issues:[{area:"guardian",source:"1",reason:"guardian-draft-source-held"}]}});
 const graph=buildReviewedClubcornerGraph(held.source);
 expect(graph.entries.map(e=>e.member.personId)).toEqual(Array.from({length:50},(_,i)=>String(i)));
 expect(graph.newGuardians).toEqual([]);
 const corrected=await inspectClubcornerUpload("tenant",async()=>upload("corrected@example.invalid"),1,deps);
 expect(corrected.preview.holdReview).toMatchObject({heldPeople:0,includedPeople:53});
 const ready=buildReviewedClubcornerGraph(corrected.source);
 expect(validateNewGuardianChoices(ready.entries.map(e=>e.member),ready.newGuardians)).toEqual(sharedDetails.newGuardians);
});
it("terminates cyclic guardian holds and keeps all-held imports blocked",async()=>{
 const input={...files(true),members:csv(memberHeaders,[familyMember("B"),familyMember("A","")]),
  detailChoices:{...sharedDetails,guardians:[link("B","A"),link("A","B")]}};
 const held=await inspectClubcornerUpload("tenant",async()=>input,1,deps);
 expect(held.preview.holdReview).toMatchObject({heldPeople:2,includedPeople:0});
 expect(held.preview.requiresReview).toBe(true);
});
it("keeps large guardian reviews paginated with one snapshot per request",async()=>{
 const ids=Array.from({length:2000},(_,i)=>String(i)),owners=ids.slice(0,500);
 const detailChoices={membershipStarts:[],membershipTypes:[],newGuardians:owners.map(draft),
  guardians:owners.map(id=>link(id,id))};
 const input={...files(true),detailChoices,members:csv(memberHeaders,ids.map((id,i)=>
  i<500?familyMember(id,i%23?"valid@example.invalid":""):member(id)))};
 expect(new TextEncoder().encode(JSON.stringify(detailChoices)).length).toBeLessThan(100000);
 const loadSnapshot=vi.fn(deps.loadSnapshot);
 const {preview}=await inspectClubcornerUpload("tenant",async()=>input,10,{...deps,loadSnapshot});
 expect(loadSnapshot).toHaveBeenCalledTimes(1);
 expect(preview.pages).toBe(40);
 expect(preview.rows).toHaveLength(50);
 expect(preview.holdReview).toMatchObject({heldPeople:22,includedPeople:1978});
 expect(preview.rows[49]).toMatchObject({personId:"499",reasons:[],
  details:{guardians:[{guardianPersonId:guardianDraftId(draft("499"))}]}});
 expect(preview.detailReview.guardianOptions.some(g=>g.id===guardianDraftId(draft("499")))).toBe(true);
});

const teams=Array.from({length:37},(_,i)=>({id:"season"+i,teamId:"team"+i,tenantId:"tenant",displayName:"Team "+i,name:"Team "+i,shortName:null,seasonName:"2026/27"}));
const reviewLimit=async(n:number,kind:"teams"|"contacts"|"mixed"|"duplicates",holdUnresolved=true)=>{
 const players=Array.from({length:n},(_,i)=>({0:"Synthetic limit",2:"Example",23:"2000-01-01",24:"pass",
  40:"Team "+(kind==="teams"||kind==="mixed"?i:0),4:kind==="contacts"?"Street "+i:"Same"}));
 const extra:Record<number,string>=kind==="mixed"?{33:"x",34:"Team 0",36:"x",37:"Ref"}:{};
 const roleChoices=kind==="mixed"?[{kind:"trainer",source:"",role:"TRAINER"},
  {kind:"referee",source:"Ref",orgUnitId:"unit",functionKey:"SCHIEDSRICHTER"}]:[];
 const data={holdUnresolved,roleChoices,members:csv(memberHeaders,[member("ok"),{...member("limit"),25:"x",...extra}]),players:csv(playerHeaders,players)};
 return inspectClubcornerUpload("tenant",async()=>data,1,{...deps,loadSnapshot:async()=>({...snapshot,teams,orgUnits:[{id:"unit",name:"Unit"}]})});
};
for(const kind of ["teams","contacts","mixed"] as const){
 it("keeps oversized "+kind+" out of confirmation only on explicit hold and restores corrected rows",async()=>{
  const max=kind==="mixed"?34:36;
  const reason=kind==="contacts"?"contact-source-limit":"assignment-limit";
  const blocked=await reviewLimit(max+1,kind,false);
  expect(blocked.preview.requiresReview).toBe(true);
  expect(blocked.source.sourceReview).toBeUndefined();
  const held=await reviewLimit(max+1,kind);
  expect(held.preview.requiresReview).toBe(false);
  const graph=buildReviewedClubcornerGraph(held.source);
  expect(graph.sourceReview?.heldPeople).toEqual([{personId:"limit",reasons:[reason]}]);
  expect(graph.entries.map(e=>e.member.personId)).toEqual(["ok"]);
  const corrected=await reviewLimit(max,kind);
  expect(corrected.preview.holdReview).toMatchObject({heldPeople:0,includedPeople:2});
  const entry=buildReviewedClubcornerGraph(corrected.source).entries.find(e=>e.member.personId==="limit")!;
  expect(entry.players.length+entry.staff.length+entry.functions.length).toBe(kind==="contacts"?1:36);
  expect(entry.contactSources).toHaveLength(kind==="contacts"?36:1);
 });
}
it("counts distinct assignments and normalized contacts instead of raw rows",async()=>{
 const {source}=await reviewLimit(37,"duplicates");
 expect(source.sourceReview?.heldPeople).toEqual([]);
 const entry=buildReviewedClubcornerGraph(source).entries.find(e=>e.member.personId==="limit")!;
 expect(entry.players).toHaveLength(1);
 expect(entry.contactSources).toHaveLength(1);
});

const identityFiles=(id:string,name:string,pass:string,holdUnresolved=true)=>({
 holdUnresolved,members:csv(memberHeaders,[member("ok"),{...member("bad"),2:name,4:id}]),
 players:csv(playerHeaders,[{0:"Synthetic bad",2:name,23:"2000-01-01",24:pass}])
});
it("blocks invalid identity fields by default and isolates only the affected person on hold",async()=>{
 const max="a".repeat(180);
 for(const [id,name,pass] of [["bad",max+"a","pass"],["bad","A\0B","pass"],["bad","Example",max+"p"],["b".repeat(200),"Example","pass"]]){
  const inspectFields=(hold:boolean)=>inspectClubcornerUpload("tenant",async()=>identityFiles(id,name,pass,hold),1,deps);
  expect((await inspectFields(false)).preview.requiresReview).toBe(true);
  const {preview,source}=await inspectFields(true);
  expect(preview.requiresReview).toBe(false);
  expect(preview.summary.identityConflicts).toBe(1);
  const graph=buildReviewedClubcornerGraph(source);
  expect(graph.entries.map(e=>e.member.personId)).toEqual(["ok"]);
  expect(validateClubcornerSourceReview(graph.sourceReview,["ok"])?.heldPeople).toEqual([{personId:id,reasons:["identity:invalid-identity"]}]);
 }
 const corrected=await inspectClubcornerUpload("tenant",async()=>identityFiles(max,max,max),1,deps);
 expect(corrected.preview.holdReview).toMatchObject({heldPeople:0,includedPeople:2});
});
it("rejects unreadable hold references before loading the snapshot or recording history",async()=>{
 const loadSnapshot=vi.fn(deps.loadSnapshot);
 for(const invalid of ["a".repeat(201),"bad\tref"]){
  for(const data of [identityFiles(invalid,"Example","pass"),identityFiles("bad","Example",invalid)]){
   await expect(inspectClubcornerUpload("tenant",async()=>data,1,{...deps,loadSnapshot})).rejects.toThrow("Invalid Clubcorner source reference");
  }
  const manifest=(await inspect(true)).source.sourceReview!;
  expect(()=>validateClubcornerSourceReview({...manifest,heldPeople:[{personId:invalid,reasons:["missing-contact"]}]},["ready"])).toThrow(/Invalid/);
 }
 expect(loadSnapshot).not.toHaveBeenCalled();
});
it("preserves distinct long source references through paginated history without truncation",async()=>{
 const prefix="p".repeat(198);
 const ids=Array.from({length:51},(_,i)=>prefix+String(i).padStart(2,"0"));
 const data={holdUnresolved:true,members:csv(memberHeaders,[member("ok"),...ids.map(id=>({...member("row"+id.slice(-2)),4:id}))]),
  players:csv(playerHeaders,[{0:"Synthetic unmatched",2:"Example",23:"2000-01-01",24:prefix+"99"}])};
 const {source,preview}=await inspectClubcornerUpload("tenant",async()=>data,1,deps);
 expect(preview.holdReview).toMatchObject({heldPeople:51,heldPlayers:1,includedPeople:1});
 const graph=buildReviewedClubcornerGraph(source);
 const sourceReview=validateClubcornerSourceReview(graph.sourceReview,["ok"]);
 const db={clubcornerImportRun:{findFirst:async()=>({id:"run",createdAt:new Date(),summaryJson:{sourceReview}})}} as unknown as Parameters<typeof readClubcornerHeldRecords>[0];
 const history=await readClubcornerHeldRecords(db,"tenant","run",2);
 expect(history.rows).toEqual([
  {kind:"PERSON",reference:prefix+"50",reasons:["identity:invalid-identity"]},
  {kind:"PLAYER",reference:prefix+"99",reasons:["unmatched"]},
 ]);
});
