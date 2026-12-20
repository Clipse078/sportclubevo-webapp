import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {createHash} from "node:crypto";
registerHooks({resolve(s,c,next){if(c.parentURL?.startsWith(new URL("../",import.meta.url).href)&&(s.startsWith("./")||s.startsWith("../"))&&!/\.(mjs|js|ts)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {currentContactManifest,createCurrentContactReviewManifest,summarizeCurrentContactCoverage,readCurrentClubcornerContactCoverage}=await import("./current-contact-coverage.ts");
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
function mockDb(summary=reviewManifest(),bindings=rows,count=bindings.length){
 const reads=[];
 const db={$transaction:async(callback,options)=>{
  assert.equal(options.isolationLevel,"RepeatableRead");
  return callback({
   clubcornerImportRun:{findFirst:async args=>{reads.push("latest");assert.equal(args.where.tenantId,"tenant");assert.deepEqual(args.orderBy,[{createdAt:"desc"},{id:"desc"}]);return{id:"current-run",source:source+":GRAPH",createdAt:new Date(reviewedAt),summaryJson:summary};}},
   clubcornerContactReviewSnapshot:{
    count:async args=>{reads.push("count");assert.deepEqual(args.where,{tenantId:"tenant",importRunId:"current-run"});return count;},
    findMany:async args=>{reads.push("links");assert.deepEqual(args.where,{tenantId:"tenant",importRunId:"current-run",personId:{in:personIds}});assert.equal(args.take,personIds.length*37+1);return bindings;}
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
