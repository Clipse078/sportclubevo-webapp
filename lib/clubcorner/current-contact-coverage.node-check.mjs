import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {createHash} from "node:crypto";
registerHooks({resolve(s,c,next){if(c.parentURL?.startsWith(new URL("../",import.meta.url).href)&&(s.startsWith("./")||s.startsWith("../"))&&!/\.(mjs|js|ts)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {currentContactManifest,createCurrentContactReviewManifest,summarizeCurrentContactCoverage,readCurrentClubcornerContactCoverage,checkCurrentClubcornerSourceMailbox}=await import("./current-contact-coverage.ts");
const source="CLUBCORNER:3502",reviewedAt="2026-12-20T08:00:00.000Z",personIds=["child-a","child-b","no-email","held"];
const scope={source,reviewedAt,personIds};
const bindingRefs=rows=>rows.map(row=>({personId:row.personId,snapshotId:row.snapshotId,fingerprint:row.snapshot.fingerprint}));
const reviewManifest=(peopleCount=3,snapshotCount=4)=>({version:1,people:peopleCount,contactReview:{...createCurrentContactReviewManifest("tenant",source+":GRAPH",3,bindingRefs(rows)),peopleCount,snapshotCount},sourceReview:{version:1,sourcePeople:peopleCount+1,membersSha256:"a".repeat(64),playersSha256:"b".repeat(64),heldPeople:[{personId:"external-held",reasons:["identity:review"]}],heldPlayers:[]}});
const contacts=(priv="",business="",parents=[])=>({version:1,emails:{private:priv,business},phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},address:{street:"",additional:"",postalCode:"",city:"",region:"",country:""},guardians:parents.map((email,i)=>({sourceSlot:i+1,name:"",email,phone:""}))});
const row=(personId,id,json,override={})=>({personId,snapshotId:id,snapshot:{id,personId,source,externalPersonId:"external-"+personId,fingerprint:createHash("sha256").update(JSON.stringify(json)).digest("hex"),contactJson:json,...override}});
const rows=[
 row("child-a","a1",contacts("A@example.invalid","",["parent@EXAMPLE.invalid"])),
 row("child-a","a2",contacts("A@EXAMPLE.invalid","work@example.invalid",["parent@example.invalid"])),
 row("child-b","b1",contacts("a@example.invalid","",["parent@example.invalid"])),
 row("no-email","n1",contacts())
];
const ready=[{subjectPersonId:"child-a",email:"parent@example.invalid"},{subjectPersonId:"child-a",email:"A@example.invalid"}];
test("current provenance is explicit and bounded; historical aggregate counts cannot stand in",()=>{
 assert.deepEqual(currentContactManifest(reviewManifest()),reviewManifest().contactReview);
 assert.equal(currentContactManifest({...reviewManifest(),contactReview:{version:1,peopleCount:3,snapshotCount:4}}),null);
 for(const bad of [null,{version:1,people:3,contactSnapshots:4},{...reviewManifest(),contactReview:{version:1,peopleCount:3,snapshotCount:112}},reviewManifest(2,1),{...reviewManifest(),sourceReview:null}]){
  assert.equal(currentContactManifest(bad),null);
 }
});
test("deduplicates a mailbox per subject, not across siblings; separates absent and zero-address people",()=>{
 const result=summarizeCurrentContactCoverage(scope,rows,ready);
 assert.deepEqual(result,{state:"REVIEWED",reviewedAt,subjects:[
  {personId:"child-a",state:"REVIEWED",known:3,covered:2,unverified:1},
  {personId:"child-b",state:"REVIEWED",known:2,covered:0,unverified:2},
  {personId:"no-email",state:"REVIEWED",known:0,covered:0,unverified:0},
  {personId:"held",state:"NOT_IN_REVIEW"}
 ],known:5,covered:2,unverified:3,notInReview:1});
 assert.doesNotMatch(JSON.stringify(result),/@example\.invalid/i);
 assert.deepEqual(summarizeCurrentContactCoverage(scope,[...rows].reverse(),ready),result);
});
test("coverage preserves the exact local part used by consent delivery, including Unicode composition",()=>{
 const unicodeRow=row("child-a","unicode",contacts("é@example.invalid"));
 const selection={source,reviewedAt,personIds:["child-a"]};
 const exact=summarizeCurrentContactCoverage(selection,[unicodeRow],[{subjectPersonId:"child-a",email:"é@EXAMPLE.invalid"}]);
 assert.equal(exact.covered,1);
 const different=summarizeCurrentContactCoverage(selection,[unicodeRow],[{subjectPersonId:"child-a",email:"e\u0301@example.invalid"}]);
 assert.equal(different.covered,0);
 assert.equal(different.unverified,1);
});
test("fails closed for corrupt, foreign, duplicated, invalid, or misbound snapshots",()=>{
 for(const bad of [
  [...rows,rows[0]],
  [...rows,row("other","foreign",contacts())],
  [row("child-a","bad",contacts(),{personId:"child-b"})],
  [row("child-a","bad",contacts(),{source:"CLUBCORNER:9999"})],
  [row("child-a","bad",contacts(),{fingerprint:"0".repeat(64)})],
  [row("child-a","bad",contacts("broken@example..invalid"))],
  [...rows,row("child-a","different-owner",contacts(),{externalPersonId:"another-source-person"})],
  [row("child-a","a",contacts(),{externalPersonId:"same-source-person"}),row("child-b","b",contacts(),{externalPersonId:"same-source-person"})]
 ])assert.deepEqual(summarizeCurrentContactCoverage(scope,bad,ready),{state:"UNAVAILABLE"});
 assert.deepEqual(summarizeCurrentContactCoverage(scope,rows,[{subjectPersonId:"foreign",email:"parent@example.invalid"}]),{state:"UNAVAILABLE"});
});
function mockDb(summary=reviewManifest(),bindings=rows,count=bindings.length,selected=personIds,runId="current-run"){
 const reads=[];
 const db={$transaction:async(callback,options)=>{
  assert.equal(options.isolationLevel,"RepeatableRead");
  return callback({
   clubcornerImportRun:{findFirst:async args=>{reads.push("latest");assert.equal(args.where.tenantId,"tenant");assert.deepEqual(args.orderBy,[{createdAt:"desc"},{id:"desc"}]);return{id:runId,source:source+":GRAPH",createdAt:new Date(reviewedAt),summaryJson:summary};}},
   clubcornerContactReviewSnapshot:{
    count:async args=>{reads.push("count");assert.deepEqual(args.where,{tenantId:"tenant",importRunId:runId});return count;},
    findMany:async args=>{reads.push("links");assert.deepEqual(args.where,{tenantId:"tenant",importRunId:runId,personId:{in:selected}});assert.equal(args.take,selected.length*37+1);return bindings;}
   }
  });
 }};
 return {db,reads};
}
test("bounded read-only comparison uses latest completed source and refuses missing links or legacy runs",async()=>{
 const current=mockDb();
 assert.equal((await readCurrentClubcornerContactCoverage(current.db,"tenant",personIds,ready)).known,5);
 assert.deepEqual(current.reads,["latest","count","links"]);
 const old=mockDb({version:1,people:3,contactSnapshots:4});
 assert.deepEqual(await readCurrentClubcornerContactCoverage(old.db,"tenant",personIds,ready),{state:"UNAVAILABLE"});assert.deepEqual(old.reads,["latest"]);
 const purged=mockDb(reviewManifest(),rows.slice(1),3);
 assert.deepEqual(await readCurrentClubcornerContactCoverage(purged.db,"tenant",personIds,ready),{state:"UNAVAILABLE"});
 await assert.rejects(readCurrentClubcornerContactCoverage(current.db,"tenant",Array.from({length:26},(_,i)=>String(i)),[]),/Select between/);
});

const sourceScope=(subjectPersonId,email,expectedReview)=>({tenantId:"tenant",subjectPersonId,email,...(expectedReview?{expectedReview}:{})});
const sourceMock=(subject,overrides={})=>mockDb(overrides.summary??reviewManifest(),overrides.bindings??rows.filter(row=>row.personId===subject),overrides.count??rows.length,[subject],overrides.runId??"current-run");
const checkSource=(mock,scope)=>mock.db.$transaction(tx=>checkCurrentClubcornerSourceMailbox(tx,scope),{isolationLevel:"RepeatableRead"});
test("additional source mailbox check binds exact subject and current review, not responder authority",async()=>{
 const mock=sourceMock("child-a");
 const match=await checkSource(mock,sourceScope("child-a","work@EXAMPLE.invalid"));
 assert.deepEqual(match,{state:"CURRENT_SOURCE",review:{reviewRunId:"current-run",subjectBindingDigest:reviewManifest().contactReview.subjectBindings.find(([id])=>id==="child-a")[2]}});
 assert.deepEqual(mock.reads,["latest","count","links"]);
 assert.doesNotMatch(JSON.stringify(match),/@example\.invalid|responder|authority/i);
 assert.deepEqual(await checkSource(sourceMock("child-a"),sourceScope("child-a","work@example.invalid",match.review)),match);
 assert.deepEqual(await checkSource(sourceMock("child-b"),sourceScope("child-b","work@example.invalid")),{state:"NOT_IN_SOURCE"});
 // A shared address is present on each independently reviewed subject, never a shared identity.
 const a=await checkSource(sourceMock("child-a"),sourceScope("child-a","parent@example.invalid"));
 const b=await checkSource(sourceMock("child-b"),sourceScope("child-b","parent@example.invalid"));
 assert.equal(a.state,"CURRENT_SOURCE");assert.equal(b.state,"CURRENT_SOURCE");assert.notDeepEqual(a.review,b.review);
 assert.deepEqual(await checkSource(sourceMock("child-b"),sourceScope("child-b","parent@example.invalid",a.review)),{state:"STALE_REVIEW"});
 assert.deepEqual(await checkSource(sourceMock("child-a"),sourceScope("child-a","a@example.invalid")),{state:"NOT_IN_SOURCE"}); // local part is case-sensitive
 assert.deepEqual(await checkSource(sourceMock("no-email"),sourceScope("no-email","parent@example.invalid")),{state:"NOT_IN_SOURCE"});
 assert.deepEqual(await checkSource(sourceMock("held"),sourceScope("held","parent@example.invalid")),{state:"NOT_IN_REVIEW"});
});
test("current mailbox proof fails closed on stale, replaced, foreign, malformed or purged source evidence",async()=>{
 const match=await checkSource(sourceMock("child-a"),sourceScope("child-a","work@example.invalid"));
 assert.equal(match.state,"CURRENT_SOURCE");
 assert.deepEqual(await checkSource(sourceMock("child-a",{runId:"new-run"}),sourceScope("child-a","work@example.invalid",match.review)),{state:"STALE_REVIEW"});
 // A new, valid review can remove one address without making the old proof reusable.
 const changed=[row("child-a","a1",contacts("A@example.invalid")),row("child-a","a2",contacts("A@example.invalid")),...rows.slice(2)];
 const summary={...reviewManifest(),contactReview:createCurrentContactReviewManifest("tenant",source+":GRAPH",3,bindingRefs(changed))};
 const newest=()=>sourceMock("child-a",{runId:"new-run",summary,bindings:changed.slice(0,2)});
 assert.deepEqual(await checkSource(newest(),sourceScope("child-a","work@example.invalid")),{state:"NOT_IN_SOURCE"});
 assert.deepEqual(await checkSource(newest(),sourceScope("child-a","A@example.invalid",match.review)),{state:"STALE_REVIEW"});
 for(const overrides of [
  {bindings:[rows[0],row("child-a","stale",contacts("work@example.invalid"))]},
  {bindings:[rows[0],{...rows[1],snapshot:{...rows[1].snapshot,contactJson:contacts("wrong@example.invalid")}}]},
  {bindings:[rows[0]],count:3},
  {summary:{version:1,people:3,contactSnapshots:4}},
  {summary:{...reviewManifest(),contactReview:createCurrentContactReviewManifest("foreign",source+":GRAPH",3,bindingRefs(rows))}}
 ])assert.deepEqual(await checkSource(sourceMock("child-a",overrides),sourceScope("child-a","work@example.invalid")),{state:"UNAVAILABLE"});
 const noRead=sourceMock("child-a");
 assert.deepEqual(await checkSource(noRead,sourceScope("child-a","not-an-email")),{state:"UNAVAILABLE"});
 assert.deepEqual(await checkSource(noRead,sourceScope("child-a","work@example.invalid",{reviewRunId:"current-run",subjectBindingDigest:"bad"})),{state:"UNAVAILABLE"});
 assert.deepEqual(noRead.reads,[]);
});
test("25 selected people, 925 exact snapshots, bounded per-subject pairs",()=>{
 const ids=Array.from({length:25},(_,i)=>"subject-"+i);
 const large=ids.flatMap(id=>Array.from({length:37},(_,j)=>row(id,id+"-"+j,contacts("same@example.invalid","work-"+j+"@example.invalid",["shared@example.invalid"]))));
 const result=summarizeCurrentContactCoverage({source,reviewedAt,personIds:ids},large,ids.map(subjectPersonId=>({subjectPersonId,email:"shared@example.invalid"})));
 assert.equal(result.known,25*39);assert.equal(result.covered,25);assert.equal(result.unverified,25*38);
 assert.deepEqual(summarizeCurrentContactCoverage({source,reviewedAt,personIds:ids},[...large,row(ids[0],"overflow",contacts())],[]),{state:"UNAVAILABLE"});
});
test("equal-count substitution of a valid but unreviewed archive cannot change current addresses",async()=>{
 for(const substitute of [
  [row("child-a","old-a",contacts("stale@example.invalid")),rows[1],rows[2],rows[3]],
  [row("child-a","a1",contacts("changed@example.invalid")),rows[1],rows[2],rows[3]],
  [rows[0],rows[1],row("held","bad",contacts("old@example.invalid")),rows[3]]
 ]){
  const db=mockDb(reviewManifest(),substitute,4);
  assert.deepEqual(await readCurrentClubcornerContactCoverage(db.db,"tenant",personIds,ready),{state:"UNAVAILABLE"});
 }
});

test("exact version-two source bindings are order independent, bounded and tenant/source specific",async()=>{
 const manifest=reviewManifest();
 assert.deepEqual(createCurrentContactReviewManifest("tenant",source+":GRAPH",3,bindingRefs([...rows].reverse())),manifest.contactReview);
 assert.throws(()=>createCurrentContactReviewManifest("tenant",source+":GRAPH",3,bindingRefs([...rows,rows[0]])),/Invalid current contact/);
 for(const [tenant,src] of [["foreign",source+":GRAPH"],["tenant","CLUBCORNER:9999:GRAPH"]]){
  const summary={...manifest,contactReview:createCurrentContactReviewManifest(tenant,src,3,bindingRefs(rows))};
  assert.deepEqual(await readCurrentClubcornerContactCoverage(mockDb(summary).db,"tenant",personIds,ready),{state:"UNAVAILABLE"});
 }
 for(const change of [
  m=>m.subjectBindings.push(m.subjectBindings[0]),m=>m.subjectBindings[1]=m.subjectBindings[0],m=>m.subjectBindings[0][1]=3,m=>m.subjectBindings[0][2]="bad"
 ]){
  const summary=structuredClone(manifest);change(summary.contactReview);assert.equal(currentContactManifest(summary),null);
 }
 const missing=mockDb(manifest,[rows[1],rows[2],rows[3]],4);
 assert.deepEqual(await readCurrentClubcornerContactCoverage(missing.db,"tenant",personIds,ready),{state:"UNAVAILABLE"});
 assert.doesNotMatch(JSON.stringify(manifest),/@example\.invalid/i);
 assert.equal((await readCurrentClubcornerContactCoverage(mockDb(manifest,[...rows].reverse()).db,"tenant",personIds,ready)).known,5);
});

test("tampered archive mailbox that normalizes to the reviewed fingerprint is not current proof",async()=>{
 const composed="é@example.invalid",decomposed="e\u0301@example.invalid";
 const selection={source,reviewedAt,personIds:["child-a"]};
 for(const slot of ["private","business","guardian"]){
  const original=slot==="private"?contacts(composed):slot==="business"?contacts("",composed):contacts("","",[composed]);
  const good=row("child-a","original",original);
  const raw=structuredClone(original);
  if(slot==="guardian")raw.guardians[0].email=decomposed;else raw.emails[slot]=decomposed;
  const tampered={...good,snapshot:{...good.snapshot,contactJson:raw}};
  const manifest={version:1,people:1,sourceReview:{version:1,sourcePeople:1,membersSha256:"a".repeat(64),playersSha256:"b".repeat(64),heldPeople:[],heldPlayers:[]},contactReview:createCurrentContactReviewManifest("tenant",source+":GRAPH",1,bindingRefs([good]))};
  assert.equal(summarizeCurrentContactCoverage(selection,[good],[{subjectPersonId:"child-a",email:composed}]).covered,1);
  assert.deepEqual(summarizeCurrentContactCoverage(selection,[tampered],[]),{state:"UNAVAILABLE"});
  assert.deepEqual(await checkSource(mockDb(manifest,[tampered],1,["child-a"]),sourceScope("child-a",composed)),{state:"UNAVAILABLE"});
 }
});

test("a selected source identity also listed as held cannot provide current mailbox proof",async()=>{
 const manifest=reviewManifest();
 manifest.sourceReview.heldPeople=[{personId:"external-child-a",reasons:["identity:review"]}];
 // Shape, counts, selected snapshot IDs and digests still agree; the overlap is contradictory.
 assert.ok(currentContactManifest(manifest));
 assert.deepEqual(await checkSource(sourceMock("child-a",{summary:manifest}),sourceScope("child-a","work@example.invalid")),{state:"UNAVAILABLE"});
 assert.deepEqual(await readCurrentClubcornerContactCoverage(mockDb(manifest).db,"tenant",personIds,ready),{state:"UNAVAILABLE"});
 // A hold on another identity does not contaminate an independently reviewed subject.
 assert.equal((await checkSource(sourceMock("child-b",{summary:manifest}),sourceScope("child-b","parent@example.invalid"))).state,"CURRENT_SOURCE");
});

test("an explicitly missing expected review never falls back to the current review",async()=>{
 const mock=sourceMock("child-a");
 assert.deepEqual(await checkSource(mock,{...sourceScope("child-a","work@example.invalid"),expectedReview:null}),{state:"UNAVAILABLE"});
 assert.deepEqual(mock.reads,[]);
});
