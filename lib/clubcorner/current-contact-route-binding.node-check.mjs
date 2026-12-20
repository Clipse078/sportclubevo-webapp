import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.startsWith(new URL("../",import.meta.url).href)&&(s.startsWith("./")||s.startsWith("../"))&&!/\.(mjs|js|ts)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {createCurrentContactReviewManifest}=await import("./current-contact-coverage.ts");
const {createCurrentClubcornerContactRouteBinding:create,verifyCurrentClubcornerContactRouteBinding:verify}=await import("./current-contact-route-binding.ts");
const {createConsentTemplateVersion}=await import("../consent/template-version.ts");
const {CONSENT_CATEGORIES}=await import("../consent/categories.ts");
const source="CLUBCORNER:3502",tenantId="tenant",subjectPersonId="child-a",responderPersonId="parent-a",email="parent@example.invalid";
const contacts=value=>({version:1,emails:{private:value,business:""},phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},address:{street:"",additional:"",postalCode:"",city:"",region:"",country:""},guardians:[]});
const snapshot=(personId,id,value)=>{const json=contacts(value);return {personId,snapshotId:id,snapshot:{id,personId,source,externalPersonId:"external-"+personId,fingerprint:createHash("sha256").update(JSON.stringify(json)).digest("hex"),contactJson:json}}};
const rows=[snapshot(subjectPersonId,"snapshot-a",email),snapshot("sibling","snapshot-b",email)];
const refs=rows.map(row=>({personId:row.personId,snapshotId:row.snapshotId,fingerprint:row.snapshot.fingerprint}));
const manifest=createCurrentContactReviewManifest(tenantId,source+":GRAPH",2,refs);
const summary={version:1,people:2,sourceReview:{version:1,sourcePeople:2,membersSha256:"a".repeat(64),playersSha256:"b".repeat(64),heldPeople:[],heldPlayers:[]},contactReview:manifest};
const wording={choiceMode:"CLUB_MEDIA",locale:"de",title:"Synthetic",introduction:"Synthetic",controller:"Synthetic",withdrawalInstructions:"Synthetic",privacyNotice:"Synthetic",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Synthetic"}))};
const template=createConsentTemplateVersion({tenantId,versionId:"template"},wording),key={version:"test-v1",secret:Buffer.alloc(32,7)};
const scope=(patch={})=>({tenantId,subjectPersonId,responderPersonId,email,templateVersionId:template.versionId,wordingHash:template.wordingHash,...patch});
function fixture(patch={}){
 const people=patch.people??[{id:subjectPersonId,email:null,isActive:true},{id:responderPersonId,email,isActive:true},{id:"sibling",email:null,isActive:true},{id:"sibling-parent",email,isActive:true}];
 const selected=patch.subjectPersonId??subjectPersonId,runId=patch.runId??"run-current";
 const tx={
  clubcornerImportRun:{findFirst:async()=>patch.run===null?null:{id:runId,source:source+":GRAPH",createdAt:new Date("2026-12-20T12:00:00Z"),summaryJson:patch.summary??summary}},
  clubcornerContactReviewSnapshot:{count:async()=>patch.count??rows.length,findMany:async()=>patch.rows??rows.filter(row=>row.personId===selected)},
  person:{findMany:async({where})=>people.filter(person=>person.isActive&&where.id.in.includes(person.id)).map(({id,email})=>({id,email}))},
  personConsentTemplateVersion:{findFirst:async()=>patch.template===null?null:{locale:patch.locale??template.wording.locale,wordingJson:patch.wording??template.wording}},
 };
 return tx;
}
test("binds exact current source subject, active responder and approved wording without exposing the mailbox",async()=>{
 const value=await create(fixture(),scope(),key);assert.ok(value);assert.equal(await verify(fixture(),scope(),value,key),true);
 assert.deepEqual(Object.keys(value).sort(),["bindingHash","recipientHash","responderPersonId","secretVersion","sourceReview","subjectPersonId","templateVersionId","tenantId","version","wordingHash"]);
 assert.doesNotMatch(JSON.stringify(value),/@|parent@example|authority|guardian/i);
});
test("shared mailboxes remain separate subject bindings and never merge identities",async()=>{
 const a=await create(fixture(),scope(),key),b=await create(fixture({subjectPersonId:"sibling"}),scope({subjectPersonId:"sibling",responderPersonId:"sibling-parent"}),key);
 assert.ok(a&&b);assert.equal(a.recipientHash,b.recipientHash);assert.notEqual(a.bindingHash,b.bindingHash);assert.notDeepEqual(a.sourceReview,b.sourceReview);
 assert.equal(await verify(fixture({subjectPersonId:"sibling"}),scope({subjectPersonId:"sibling",responderPersonId:"sibling-parent"}),b,key),true);
});
test("a canonically different local part cannot reuse a route binding",async()=>{
 const composed="é@example.invalid",decomposed="e\u0301@example.invalid",row=snapshot(subjectPersonId,"unicode",composed),contactReview=createCurrentContactReviewManifest(tenantId,source+":GRAPH",1,[{personId:row.personId,snapshotId:row.snapshotId,fingerprint:row.snapshot.fingerprint}]);
 const localSummary={...summary,people:1,sourceReview:{...summary.sourceReview,sourcePeople:1},contactReview};
 const tx=fixture({rows:[row],count:1,summary:localSummary,people:[{id:subjectPersonId,email:null,isActive:true},{id:responderPersonId,email:composed,isActive:true}]});
 const value=await create(tx,scope({email:composed}),key);assert.ok(value);assert.equal(await verify(tx,scope({email:decomposed}),value,key),false);
});
test("held, absent, stale or substituted current-source evidence cannot create or verify a binding",async()=>{
 assert.equal(await create(fixture({run:null}),scope(),key),null);
 assert.equal(await create(fixture({rows:[]}),scope(),key),null);
 const value=await create(fixture(),scope(),key);assert.ok(value);
 assert.equal(await verify(fixture({runId:"run-new"}),scope(),value,key),false);
 assert.equal(await verify(fixture({rows:[snapshot(subjectPersonId,"replacement","other@example.invalid")]}),scope(),value,key),false);
});
test("identity, canonical responder mailbox and approved exact club-media wording fail closed",async()=>{
 for(const tx of [
  fixture({people:[{id:subjectPersonId,email:null,isActive:true}]}),
  fixture({people:[{id:subjectPersonId,email:null,isActive:true},{id:responderPersonId,email:"other@example.invalid",isActive:true}]}),
  fixture({template:null}),fixture({locale:"fr"}),fixture({wording:{...template.wording,choiceMode:undefined}})
 ])assert.equal(await create(tx,scope(),key),null);
});
test("scope, review, recipient, wording and key tampering cannot verify",async()=>{
 const value=await create(fixture(),scope(),key);assert.ok(value);
 const mutations=[
  v=>v.tenantId="foreign",v=>v.subjectPersonId="sibling",v=>v.responderPersonId="other",v=>v.templateVersionId="other",v=>v.wordingHash="0".repeat(64),
  v=>v.sourceReview.reviewRunId="other",v=>v.sourceReview.subjectBindingDigest="0".repeat(64),v=>v.recipientHash="0".repeat(64),v=>v.bindingHash="0".repeat(64),v=>v.secretVersion="new",
  v=>v.email="parent@example.invalid",v=>v.sourceReview.email="parent@example.invalid"
 ];
 for(const mutate of mutations){const changed=structuredClone(value);mutate(changed);assert.equal(await verify(fixture(),scope(),changed,key),false);}
 assert.equal(await verify(fixture(),scope(),value,{version:key.version,secret:Buffer.alloc(32,8)}),false);
});
test("malformed inputs and undersized keys stop before source reads",async()=>{
 let reads=0;const tx=fixture();tx.clubcornerImportRun.findFirst=async()=>{reads++;return null};
 assert.equal(await create(tx,scope({email:"broken@example..invalid"}),key),null);assert.equal(reads,0);
 await assert.rejects(create(tx,scope(),{version:"bad version",secret:Buffer.alloc(32)}),/key unavailable/);assert.equal(reads,0);
 await assert.rejects(verify(tx,scope(),{}, {version:"v",secret:Buffer.alloc(8)}),/key unavailable/);assert.equal(reads,0);
});
test("local mocked route creation plus revalidation stays below the app-wide 300 ms ceiling",async t=>{
 const tx=fixture(),methods=[
  [tx.clubcornerImportRun,"findFirst"],[tx.clubcornerContactReviewSnapshot,"count"],[tx.clubcornerContactReviewSnapshot,"findMany"],
  [tx.person,"findMany"],[tx.personConsentTemplateVersion,"findFirst"],
 ];
 const counts=new Map();for(const [owner,name] of methods){const original=owner[name];owner[name]=async(...args)=>{counts.set(name,(counts.get(name)??0)+1);return original(...args);};}
 for(let index=0;index<10;index++){const value=await create(tx,scope(),key);assert.ok(value);assert.equal(await verify(tx,scope(),value,key),true);}
 counts.clear();const samples=[];
 for(let index=0;index<100;index++){const started=performance.now(),value=await create(tx,scope(),key);assert.ok(value);assert.equal(await verify(tx,scope(),value,key),true);samples.push(performance.now()-started);}
 samples.sort((a,b)=>a-b);const p95=samples[Math.ceil(samples.length*.95)-1],median=samples[Math.floor(samples.length/2)];
 assert.ok(p95<300,`local p95 ${p95.toFixed(2)} ms exceeds 300 ms`);
 assert.deepEqual(Object.fromEntries(counts),{findFirst:400,count:200,findMany:400});
 t.diagnostic(`local mocked create+verify: median ${median.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms; no network or PostgreSQL included`);
});
test("caller and route must agree on the exact review before any source lookup",async()=>{
 const tx=fixture(),value=await create(tx,scope(),key);
 assert.ok(value);
 const review=value.sourceReview;
 assert.equal(await verify(tx,scope({expectedReview:{...review}}),value,key),true);
 let reads=0;
 const original=tx.clubcornerImportRun.findFirst;
 tx.clubcornerImportRun.findFirst=async(...args)=>{reads++;return original(...args);};
 for(const expectedReview of [{...review,reviewRunId:review.reviewRunId+"-other"},{...review,subjectBindingDigest:review.subjectBindingDigest==="a".repeat(64)?"b".repeat(64):"a".repeat(64)}]){
  assert.equal(await verify(tx,scope({expectedReview}),value,key),false);
 }
 assert.equal(reads,0);
});

test("forged or different-mailbox bindings fail before reading current source, valid bindings still recheck",async()=>{
 const tx=fixture(),value=await create(tx,scope(),key);assert.ok(value);
 const methods=[[tx.clubcornerImportRun,"findFirst"],[tx.clubcornerContactReviewSnapshot,"count"],[tx.clubcornerContactReviewSnapshot,"findMany"],[tx.person,"findMany"],[tx.personConsentTemplateVersion,"findFirst"]];
 let reads=0;for(const [owner,name] of methods){const read=owner[name];owner[name]=async(...args)=>{reads++;return read(...args);};}
 for(const changed of [{...value,bindingHash:"0".repeat(64)},{...value,recipientHash:"1".repeat(64)},{...value,sourceReview:{...value.sourceReview,subjectBindingDigest:"2".repeat(64)}}])assert.equal(await verify(tx,scope(),changed,key),false);
 assert.equal(await verify(tx,scope({email:"other@example.invalid"}),value,key),false);
 assert.equal(await verify(tx,scope(),value,{version:key.version,secret:Buffer.alloc(32,8)}),false);
 assert.equal(reads,0);
 assert.equal(await verify(tx,scope(),value,key),true);assert.equal(reads,5);
});

test("an authentic route cannot use a current snapshot contradicted by an identity hold",async()=>{
 const binding=await create(fixture(),scope(),key);assert.ok(binding);
 const contradictory={...summary,sourceReview:{...summary.sourceReview,sourcePeople:3,heldPeople:[{personId:"external-"+subjectPersonId,reasons:["identity:review"]}]}};
 assert.equal(await verify(fixture({summary:contradictory}),scope(),binding,key),false);
 assert.equal(await create(fixture({summary:contradictory}),scope(),key),null);
 const siblingScope=scope({subjectPersonId:"sibling",responderPersonId:"sibling-parent"});
 assert.ok(await create(fixture({summary:contradictory,subjectPersonId:"sibling"}),siblingScope,key));
});
test("an explicit null expected review cannot mint an unbound route",async()=>{
 const tx=fixture();let reads=0;
 const original=tx.clubcornerImportRun.findFirst;
 tx.clubcornerImportRun.findFirst=async(...args)=>{reads++;return original(...args);};
 assert.equal(await create(tx,scope({expectedReview:null}),key),null);
 assert.equal(reads,0);
});
