import test from "node:test";
import assert from "node:assert/strict";
import {contactSelection,contactSummary,campaignContactSummary,runContactReview} from "./bulk-contact-review.ts";
const ids=Array.from({length:746},(_,i)=>"fixture-"+i);
const row=(id,group="Eigene E-Mail vorhanden",review=false,eligibility="IMPORT_ONLY")=>({id,group,review,eligibility});
const success=batch=>({ok:true,rows:batch.map(id=>row(id))});

test("all 746 CSV contacts are checked once in 30 sequential groups, never more than 25",async()=>{
 let inFlight=0,peak=0,seen=[],sizes=[],progress=[];
 const status=await runContactReview(contactSelection(ids,"all"),[],async batch=>{
  inFlight++;peak=Math.max(peak,inFlight);sizes.push(batch.length);seen.push(...batch);
  await Promise.resolve();inFlight--;return success(batch);
 },rows=>progress.push(rows.length),()=>false);
 assert.equal(status,"COMPLETE");assert.equal(peak,1);assert.deepEqual(seen,ids);
 assert.equal(sizes.length,30);assert.ok(sizes.slice(0,-1).every(n=>n===25));assert.equal(sizes.at(-1),21);
 assert.equal(progress.at(-1),746);
});
test("scope presets are bounded by matching IDs and remove duplicate selections",()=>{
 assert.equal(contactSelection(ids,"100").length,100);
 assert.equal(contactSelection(ids,"250").length,250);
 assert.equal(contactSelection(ids,"25").length,25);
 assert.deepEqual(contactSelection(["a","a","b"],"all"),["a","b"]);
});
test("pause keeps the current successful group and resume only requests unresolved contacts",async()=>{
 let stopped=false,checked=[],seen=[];
 const state=await runContactReview(ids,[],async batch=>{seen.push(...batch);stopped=true;return success(batch)},rows=>{checked=rows},()=>stopped);
 assert.equal(state,"PAUSED");assert.equal(checked.length,25);
 stopped=false;
 const resumed=await runContactReview(ids,checked,async batch=>{seen.push(...batch);return success(batch)},rows=>{checked=rows},()=>stopped);
 assert.equal(resumed,"COMPLETE");assert.equal(checked.length,746);assert.deepEqual(seen,ids);
});
test("failed group and malformed response never advance progress; retry starts at the unresolved group",async()=>{
 let checked=[],calls=0;
 const state=await runContactReview(ids,[],async batch=>{if(++calls===2)throw Error("fixture failure");return success(batch)},rows=>{checked=rows},()=>false);
 assert.equal(state,"FAILED");assert.equal(checked.length,25);
 const invalid=await runContactReview(ids,checked,async batch=>({ok:true,rows:batch.map(()=>row(batch[0]))}),rows=>{checked=rows},()=>false);
 assert.equal(invalid,"FAILED");assert.equal(checked.length,25);
 let first;
 const resumed=await runContactReview(ids,checked,async batch=>{first??=batch[0];return success(batch)},rows=>{checked=rows},()=>false);
 assert.equal(first,ids[25]);assert.equal(resumed,"COMPLETE");assert.equal(checked.length,746);
});
test("permission or scope change halts immediately without another request",async()=>{
 let calls=0;
 const state=await runContactReview(ids,[],async()=>{calls++;return {ok:false,reason:"DENIED"}},()=>assert.fail("must not count denied batch"),()=>false);
 assert.equal(state,"DENIED");assert.equal(calls,1);
});
test("contact availability, genuine data exceptions, automatic CSV routing and route suitability are separate",()=>{
 const results=[row("a"),row("b","CSV-Elternkontakt vorhanden",false,"CSV_ROUTE_PENDING"),row("c","Eigene E-Mail fehlt",true,"ROUTE_HELD"),row("d","Elternkontakt verknüpft",false,"ROUTE_READY"),row("e","Eigene E-Mail vorhanden",false,"POLICY_UNAVAILABLE")];
 assert.deepEqual(contactSummary(results),{available:3,exceptions:1,open:1,importOnly:1,routeReady:1,routeHeld:1,policyUnavailable:1});
});

test("campaign statuses are exclusive even when excluded contacts have missing data and held contacts have emails",()=>{
 const results=[
  ...Array.from({length:605},(_,i)=>row("r"+i,"Eigene E-Mail vorhanden",false,"ROUTE_READY")),
  ...Array.from({length:109},(_,i)=>({...row("m"+i,"Elternkontakt prüfen",true,"ROUTE_HELD"),holdReason:"CONTACT_MISSING"})),
  ...Array.from({length:10},(_,i)=>({...row("h"+i,"Eigene E-Mail vorhanden",false,"ROUTE_HELD"),holdReason:"SELF_EXISTING"})),
  ...Array.from({length:22},(_,i)=>row("x"+i,i<3?"Eigene E-Mail fehlt":"Eigene E-Mail vorhanden",i<3,"IMPORT_ONLY"))
 ];
 const summary=campaignContactSummary(results);
 assert.deepEqual(summary,{ready:605,automatic:0,held:119,excluded:22,contactExceptions:109,routingExceptions:10,reasons:{CONTACT_MISSING:109,SELF_EXISTING:10}});
 assert.equal(summary.ready+summary.automatic+summary.held+summary.excluded,746);
 const pending=campaignContactSummary([row("a","CSV-Elternkontakt vorhanden",true,"CSV_ROUTE_PENDING")]);
 assert.equal(pending.automatic,1);
 assert.equal(pending.held,0);
});
