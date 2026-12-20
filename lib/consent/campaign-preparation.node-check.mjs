import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {prepareConsentInvitationCampaign:prepare}=await import("./campaign-preparation.ts");
const {consentCampaignPreparationFingerprint:hash,assertCompleteConsentCampaign:complete}=await import("./campaign-preparation-binding.ts");
const {createClubImageTemplate:create}=await import("./club-image-template.ts");
const key="ad14d8c2-3523-45eb-91fc-8bc44cb113ba",now=new Date("2026-12-15T12:00:00Z");
function fixture(size=2){
 const template=create({tenantId:"club",versionId:"policy"},{clubName:"Synthetic",controller:"Synthetic",privacyNotice:"Synthetic",withdrawalInstructions:"Synthetic",officialChannels:"https://club.example"});
 const state={rows:[],links:[],failAt:0,reads:0,transactions:0,locks:0,deliveries:0};
 const commands=Array.from({length:size},(_,i)=>({tenantId:"club",campaignKey:key,subjectPersonId:"child"+i,responderPersonId:"parent"+i,templateVersionId:"policy",wordingHash:template.wordingHash,origin:"https://club.example",from:"Club <club@example.invalid>",expectedEmail:"parent"+i+"@example.invalid"}));
 const tx={
  $executeRaw:async()=>{state.locks++;return 1;},
  $queryRaw:async()=>[],
  person:{findFirst:async({where})=>({email:where.id+"@example.invalid"}),findMany:async({where})=>where.id.in.map(id=>({id}))},
  guardianRelationship:{findFirst:async()=>({id:"guardian"})},
  personConsentAuthorityDeclaration:{findMany:async()=>[]},
  personConsentTemplateVersion:{findFirst:async()=>({wordingJson:template.wording,locale:template.wording.locale})},
  personConsentInvitationLink:{create:async({data})=>{state.links.push(data);return {id:data.id};}},
  consentInvitationDelivery:{
   findMany:async({where})=>state.rows.filter(row=>row.tenantId===where.tenantId&&row.campaignKey===where.campaignKey),
   findUnique:async({where})=>state.rows.find(row=>row.tenantId===where.tenantId_dedupeKey.tenantId&&row.dedupeKey===where.tenantId_dedupeKey.dedupeKey)??null,
   create:async({data})=>{state.reads++;if(state.reads===state.failAt)throw Error("synthetic interruption");state.rows.push(data);return {id:data.id};}
  }
 };
 const db={$transaction:async(work,options)=>{state.transactions++;assert.equal(options.isolationLevel,"Serializable");const saved=structuredClone({rows:state.rows,links:state.links});try{return await work(tx);}catch(error){state.rows=saved.rows;state.links=saved.links;throw error;}}};
 const deps={db,now:()=>now,authorize:async()=>({tenantId:"club",actorPersonId:"staff"}),encryptionKeyId:"key",encryptionKey:()=>Buffer.alloc(32,31),deliveryEnabled:false,deliver:async()=>{state.deliveries++;throw Error("must not send");}};
 return {state,commands,tx,deps};
}
test("the exact recipient set has order-independent tenant and key bindings",()=>{
 const a="a".repeat(64),b="b".repeat(64);
 assert.equal(hash("club",key,[a,b]),hash("club",key,[b,a]));
 assert.notEqual(hash("other",key,[a,b]),hash("club",key,[a,b]));
 assert.notEqual(hash("club","other",[a,b]),hash("club",key,[a,b]));
 for(const keys of [[],[a,a],Array(26).fill(a),["bad"]])assert.throws(()=>hash("club",key,keys));
});
test("partial legacy altered and inconsistent preparation markers cannot be approved",()=>{
 const keys=["a".repeat(64),"b".repeat(64)],fingerprint=hash("club",key,keys),rows=keys.map(dedupeKey=>({dedupeKey,preparationFingerprint:fingerprint,preparationSize:2}));
 assert.equal(complete("club",key,rows),fingerprint);
 for(const value of [rows.slice(0,1),rows.map(r=>({...r,preparationSize:null})),rows.map(r=>({...r,preparationFingerprint:null})),[rows[0],{...rows[1],dedupeKey:"c".repeat(64)}]])assert.throws(()=>complete("club",key,value));
});
test("the whole campaign commits once without nested transactions or mail",async()=>{
 const f=fixture(),result=await prepare(f.commands,f.deps);
 assert.equal(result.prepared,2);assert.equal(result.replayed,false);assert.equal(f.state.transactions,1);assert.equal(f.state.locks,1);assert.equal(f.state.rows.length,2);assert.equal(f.state.links.length,2);assert.equal(f.state.deliveries,0);
 assert.equal(complete("club",key,f.state.rows),f.state.rows[0].preparationFingerprint);
});
test("a failure after the first invitation rolls back every link and delivery",async()=>{
 const f=fixture();f.state.failAt=2;await assert.rejects(prepare(f.commands,f.deps),/interruption/);assert.equal(f.state.rows.length,0);assert.equal(f.state.links.length,0);assert.equal(f.state.deliveries,0);
 f.state.failAt=0;assert.equal((await prepare(f.commands,f.deps)).prepared,2);assert.equal(f.state.rows.length,2);
});
test("lost response recovery reuses the entire committed campaign without creating links",async()=>{
 const f=fixture();await prepare(f.commands,f.deps);const ids=f.state.rows.map(r=>r.id),links=f.state.links.map(r=>r.id);
 const result=await prepare([...f.commands].reverse(),f.deps);assert.equal(result.replayed,true);assert.deepEqual(f.state.rows.map(r=>r.id),ids);assert.deepEqual(f.state.links.map(r=>r.id),links);
});
test("a campaign key cannot be reused for a subset extra recipient new mailbox or another operator",async()=>{
 const f=fixture();await prepare(f.commands,f.deps);
 for(const changed of [f.commands.slice(0,1),[...f.commands,{...f.commands[0],subjectPersonId:"new"}],f.commands.map((c,i)=>i?c:{...c,expectedEmail:"changed@example.invalid"})])await assert.rejects(prepare(changed,f.deps),/already bound/);
 await assert.rejects(prepare(f.commands,{...f.deps,authorize:async()=>({tenantId:"club",actorPersonId:"other"})}),/already bound/);assert.equal(f.state.rows.length,2);
});
test("contact drift or revoked permission during preparation rolls back the campaign",async()=>{
 for(const kind of ["contact","permission"]){const f=fixture();if(kind==="contact")f.tx.person.findFirst=async()=>({email:"changed@example.invalid"});else {let checks=0;f.deps.authorize=async()=>++checks<4?{tenantId:"club",actorPersonId:"staff"}:null;}
 await assert.rejects(prepare(f.commands,f.deps));assert.equal(f.state.rows.length,0);assert.equal(f.state.links.length,0);}
});
test("mixed tenant policy origin and reminder scopes fail before a transaction",async()=>{
 for(const patch of [{tenantId:"foreign"},{templateVersionId:"other"},{origin:"https://other.example"},{reminderOfInvitationId:"original"}]){const f=fixture();await assert.rejects(prepare([f.commands[0],{...f.commands[1],...patch}],f.deps));assert.equal(f.state.transactions,0);}
});
test("the 25-recipient limit is enforced before construction",async()=>{
 const f=fixture(25);assert.equal((await prepare(f.commands,f.deps)).prepared,25);assert.equal(f.state.rows.length,25);const g=fixture(26);await assert.rejects(prepare(g.commands,g.deps));assert.equal(g.state.transactions,0);
});
test("reminder rounds use the same atomic boundary and rollback when one original is ineligible",async()=>{
 for(const blocked of [false,true]){
  const f=fixture();f.deps.reminderPolicy={minIntervalSeconds:86400,maxReminders:2};
  f.commands.forEach((command,index)=>{command.reminderOfInvitationId="original"+index;});
  f.tx.personConsentDecision={findFirst:async()=>null};
  f.tx.consentInvitationDelivery.findFirst=async()=>({sentAt:new Date("2026-12-01T12:00:00Z"),updatedAt:new Date("2026-12-01T12:00:00Z")});
  const template=create({tenantId:"club",versionId:"policy"},{clubName:"Synthetic",controller:"Synthetic",privacyNotice:"Synthetic",withdrawalInstructions:"Synthetic",officialChannels:"https://club.example"});
  f.tx.personConsentInvitationLink.findFirst=async({where})=>{const index=Number(where.id.slice(-1));return blocked&&index===1?null:{subjectPersonId:"child"+index,responderPersonId:"parent"+index,templateVersionId:"policy",wordingHash:template.wordingHash,template:{wordingHash:template.wordingHash,wordingJson:template.wording}};};
  if(blocked){await assert.rejects(prepare(f.commands,f.deps));assert.equal(f.state.rows.length,0);assert.equal(f.state.links.length,0);}
  else {assert.equal((await prepare(f.commands,f.deps)).prepared,2);assert.ok(f.state.rows.every(row=>row.reminderOfInvitationId));}
 }
});

test("same subject and normalized mailbox cannot create deliveries for two responders",async()=>{const f=fixture();f.commands[1].subjectPersonId=f.commands[0].subjectPersonId;f.commands[1].expectedEmail="parent0@EXAMPLE.invalid";f.tx.person.findFirst=async()=>({email:"parent0@example.invalid"});await assert.rejects(prepare(f.commands,f.deps),/duplicate subject mailbox/);assert.equal(f.state.transactions,0);assert.equal(f.state.rows.length,0);assert.equal(f.state.links.length,0);assert.equal(f.state.deliveries,0);});
test("a shared inbox still permits independent subject invitations",async()=>{const f=fixture();f.commands[1].expectedEmail="parent0@EXAMPLE.invalid";f.tx.person.findFirst=async()=>({email:"parent0@example.invalid"});assert.equal((await prepare(f.commands,f.deps)).prepared,2);assert.equal(f.state.rows.length,2);assert.equal(f.state.deliveries,0);});

const {withSyntheticCampaignRollback}=await import("./campaign-preparation-test-retry.mjs");
const aborted=code=>Object.assign(new Error("Synthetic transaction abort"),{code});
function rollbackFixture(){
 let attempts=0,rows=[];
 const db={$transaction:async(work,options)=>{
  attempts++;
  assert.deepEqual(options,{isolationLevel:"Serializable",timeout:15000});
  const before=[...rows];
  try{return await work({insert:value=>rows.push(value),rows:()=>[...rows]});}
  catch(error){rows=before;throw error;}
 }};
 return {db,attempts:()=>attempts,rows:()=>rows};
}
test("a confirmed pre-handoff transaction abort restarts the entire disposable snapshot",async()=>{
 const f=rollbackFixture();let handoffs=0;
 const count=await withSyntheticCampaignRollback(f.db,async(tx,markHandoff)=>{
  assert.deepEqual(tx.rows(),[]);
  tx.insert("answer");
  if(f.attempts()===1)throw aborted("P2034");
  if(f.attempts()===2)throw Object.assign(aborted("P2010"),{meta:{code:"40001"}});
  markHandoff();handoffs++;
 });
 assert.equal(count,3);assert.equal(f.attempts(),3);assert.equal(handoffs,1);assert.deepEqual(f.rows(),[]);
});
test("confirmed contention exhausts the finite transaction retry budget and preserves the error",async()=>{
 const f=rollbackFixture(),error=aborted("P2034");
 await assert.rejects(withSyntheticCampaignRollback(f.db,async tx=>{tx.insert("answer");throw error;}),e=>e===error);
 assert.equal(f.attempts(),3);assert.deepEqual(f.rows(),[]);
});
test("a fake handoff followed by a database rollback must never be replayed",async()=>{
 const f=rollbackFixture(),error=aborted("P2034");let handoffs=0;
 await assert.rejects(withSyntheticCampaignRollback(f.db,async(tx,markHandoff)=>{
  tx.insert("answer");markHandoff();handoffs++;throw error;
 }),e=>e===error);
 assert.equal(f.attempts(),1);assert.equal(handoffs,1);assert.deepEqual(f.rows(),[]);
});
test("non-serialization errors and assertion failures cannot become passing rollbacks",async()=>{
 for(const error of [aborted("P2028"),aborted("P2002"),new Error("Unknown transaction outcome"),new assert.AssertionError({message:"Synthetic wrong subject"})]){
  const f=rollbackFixture();
  await assert.rejects(withSyntheticCampaignRollback(f.db,async tx=>{tx.insert("answer");throw error;}),e=>e===error);
  assert.equal(f.attempts(),1);assert.deepEqual(f.rows(),[]);
 }
});

test("a nested mutation abort is not masked by a 25P02 cleanup in the same disposable transaction",async()=>{
 const f=rollbackFixture(),error=Object.assign(new Error("Synthetic PostgreSQL serialization abort"),{name:"DriverAdapterError",cause:{originalCode:"40001"}});
 let cleanupWrites=0, successfulHolds=0, fakeHandoffs=0;
 const count=await withSyntheticCampaignRollback(f.db,async(tx,markHandoff,scope)=>{
  assert.deepEqual(tx.rows(),[]);
  tx.insert("lease");
  try{await scope.run(async()=>{if(f.attempts()===1)throw error;tx.insert("changed recipient");});}
  catch{
   // A service normally restores the claim in a new transaction. Here its
   // fake DB is the same outer snapshot, so no follow-up SQL is permitted.
   await scope.run(async()=>{cleanupWrites++;throw Object.assign(new Error("Current transaction is aborted"),{code:"25P02"});});
   markHandoff();fakeHandoffs++;
  }
  successfulHolds++;tx.insert("held");
 });
 assert.equal(count,2);assert.equal(f.attempts(),2);assert.equal(cleanupWrites,0);
 assert.equal(successfulHolds,1);assert.equal(fakeHandoffs,0);assert.deepEqual(f.rows(),[]);
});
test("a bare already-aborted error is not evidence for replay",async()=>{
 const f=rollbackFixture(),error=Object.assign(new Error("Synthetic unknown abort"),{name:"DriverAdapterError",cause:{originalCode:"25P02"}});
 await assert.rejects(withSyntheticCampaignRollback(f.db,async(tx,_mark,scope)=>scope.run(async()=>{throw error;})),e=>e===error);
 assert.equal(f.attempts(),1);
});
test("a captured abort cannot be silently swallowed and reported as a successful rollback",async()=>{
 const f=rollbackFixture(),error=aborted("P2034");let completed=0;
 const result=await withSyntheticCampaignRollback(f.db,async(tx,_mark,scope)=>{
  if(f.attempts()===1){try{await scope.run(async()=>{throw error;});}catch{}return;}
  completed++;tx.insert("verified");
 });
 assert.equal(result,2);assert.equal(completed,1);assert.deepEqual(f.rows(),[]);
});
test("captured serialization abort after an unexpected fake handoff fails without replay",async()=>{
 const f=rollbackFixture(),error=aborted("P2034");let handoffs=0,cleanupWrites=0;
 await assert.rejects(withSyntheticCampaignRollback(f.db,async(tx,mark,scope)=>{
  mark();handoffs++;
  try{await scope.run(async()=>{throw error;});}catch{await scope.run(async()=>{cleanupWrites++;});}
 }),e=>e===error);
 assert.equal(f.attempts(),1);assert.equal(handoffs,1);assert.equal(cleanupWrites,0);
});
