import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/consent/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {approveConsentTemplate:approve,recordConsentDecision:record,recordConsentSubmission:submit}=await import("./write-service.ts");
const {createConsentTemplateVersion}=await import("./template-version.ts");
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const version=createConsentTemplateVersion({tenantId:"a",versionId:"v1"},{locale:"de",title:"Synthetic",introduction:"Synthetic",controller:"Synthetic",withdrawalInstructions:"Synthetic",privacyNotice:"Synthetic",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Synthetic"}))});
const command=(patch={})=>({tenantId:"a",personId:"child",templateVersionId:"v1",wordingHash:version.wordingHash,authorityEvidenceId:"proof",category:CONSENT_CATEGORIES[0],decision:"GRANTED",requestKey:"request-1",...patch});
function fixture(){
 const state={templates:[{id:"v1",tenantId:"a",locale:"de",wordingJson:version.wording,wordingHash:version.wordingHash,status:"APPROVED",approvedByPersonId:"actor",approvedAt:new Date()}],people:[{id:"actor",tenantId:"a",isActive:true},{id:"child",tenantId:"a",isActive:true},{id:"sibling",tenantId:"a",isActive:true}],proofs:[{id:"proof",tenantId:"a",subjectPersonId:"child",actorPersonId:"actor",templateVersionId:"v1",wordingHash:version.wordingHash}],decisions:[]};
 const counters={transactions:0,auth:[],creates:0};
 const match=(row,where)=>Object.entries(where).every(([k,v])=>row[k]===v);
 const tx={person:{findFirst:async({where})=>state.people.find(p=>match(p,where))??null},$queryRaw:async()=>[],
 personConsentTemplateVersion:{findFirst:async({where})=>state.templates.find(p=>match(p,where))??null,update:async({where,data})=>Object.assign(state.templates.find(p=>p.id===where.id),data)},
 personConsentAuthorityEvidence:{findFirst:async({where})=>state.proofs.find(p=>match(p,where))??null},
 personConsentDecision:{findMany:async({where})=>state.decisions.filter(p=>match(p,where)),findFirst:async({where,orderBy})=>{const rows=state.decisions.filter(p=>match(p,where));if(orderBy)rows.sort((a,b)=>b.sequence-a.sequence);return rows[0]??null;},create:async({data})=>{counters.creates++;state.decisions.push(data);return data;}}};
 const deps={authorize:async operation=>{counters.auth.push(operation);return {tenantId:"a",actorPersonId:"actor"};},db:{$transaction:async work=>{counters.transactions++;const before=structuredClone(state);try{return await work(tx);}catch(e){Object.assign(state,before);throw e;}}}};
 return {state,counters,tx,deps};
}
test("fresh operation authorization runs before database work and foreign tenants are rejected",async()=>{
 const f=fixture();f.deps.authorize=async()=>null;
 await assert.rejects(record(command(),f.deps),/access denied/);assert.equal(f.counters.transactions,0);
 f.deps.authorize=async()=>({tenantId:"b",actorPersonId:"actor"});
 await assert.rejects(approve({tenantId:"a",templateVersionId:"v1",wordingHash:version.wordingHash},f.deps),/access denied/);assert.equal(f.counters.transactions,0);
});
test("approval validates exact wording and active actor before draft transition",async()=>{
 const f=fixture(),c={tenantId:"a",templateVersionId:"v1",wordingHash:version.wordingHash};
 f.state.templates[0].status="DRAFT";f.state.templates[0].approvedByPersonId=null;f.state.templates[0].approvedAt=null;
 assert.equal((await approve(c,f.deps)).replayed,false);assert.equal(f.state.templates[0].approvedByPersonId,"actor");
 assert.equal((await approve(c,f.deps)).replayed,true);assert.deepEqual(f.counters.auth,["APPROVE_TEMPLATE","APPROVE_TEMPLATE"]);
 f.state.templates[0].wordingJson={...version.wording,title:"tampered"};await assert.rejects(approve(c,f.deps),/integrity/);
});
test("retired templates conflicting approvers and inactive actors cannot be approved",async()=>{
 for(const change of [f=>f.state.templates[0].status="RETIRED",f=>f.state.templates[0].approvedByPersonId="other",f=>f.state.people[0].isActive=false]){
  const f=fixture();change(f);await assert.rejects(approve({tenantId:"a",templateVersionId:"v1",wordingHash:version.wordingHash},f.deps));
 }
});
test("borrowed guardian evidence and another child's proof cannot authorise a decision",async()=>{
 for(const patch of [{actorPersonId:"other"},{subjectPersonId:"sibling"},{tenantId:"b"},{templateVersionId:"v2"},{wordingHash:"0".repeat(64)}]){
  const f=fixture();Object.assign(f.state.proofs[0],patch);await assert.rejects(record(command(),f.deps),/authority/);assert.equal(f.state.decisions.length,0);
 }
});
test("exact replay does not append but changed content with the same request is rejected",async()=>{
 const f=fixture(),first=await record(command(),f.deps),retry=await record(command(),f.deps);
 assert.equal(first.replayed,false);assert.equal(retry.replayed,true);assert.equal(retry.decisionId,first.decisionId);assert.equal(f.counters.creates,1);
 await assert.rejects(record(command({decision:"DENIED"}),f.deps),/Conflicting/);
 assert.equal(f.state.decisions.length,1);assert.deepEqual(f.counters.auth,["RECORD_DECISION","RECORD_DECISION","RECORD_DECISION"]);
});
test("per-purpose sequence continues across versions while unrelated categories remain independent",async()=>{
 const f=fixture();f.state.decisions.push({tenantId:"a",personId:"child",category:CONSENT_CATEGORIES[0],sequence:5,requestKey:"old",templateVersionId:"older"});
 assert.equal((await record(command(),f.deps)).sequence,6);
 assert.equal((await record(command({category:"SPONSOR_ADVERTISING",requestKey:"sponsor"}),f.deps)).sequence,1);
});
test("retirement permits withdrawal and exact retry but rejects new grants and denies",async()=>{
 const f=fixture();await record(command(),f.deps);f.state.templates[0].status="RETIRED";
 assert.equal((await record(command(),f.deps)).replayed,true);
 for(const decision of ["GRANTED","DENIED"])await assert.rejects(record(command({decision,requestKey:"late"}),f.deps));
 const result=await record(command({decision:"WITHDRAWN",requestKey:"withdraw"}),f.deps);assert.equal(result.sequence,2);
});
test("malformed unknown purposes hashes and sequence overflow cannot write",async()=>{
 for(const patch of [{category:"UNKNOWN"},{decision:"PENDING"},{requestKey:" "},{wordingHash:"invalid"},{personId:"bad"+String.fromCharCode(0)}]){
  const f=fixture();await assert.rejects(record(command(patch),f.deps));assert.equal(f.state.decisions.length,0);
 }
 const f=fixture();f.state.decisions.push({tenantId:"a",personId:"child",category:CONSENT_CATEGORIES[0],sequence:2147483647,requestKey:"old"});
 await assert.rejects(record(command(),f.deps),/exhausted/);
});
test("only bounded serialisation conflicts retry and failed transactions leave no decision",async()=>{
 const f=fixture(),real=f.deps.db.$transaction;let attempts=0;
 f.deps.db.$transaction=async work=>{if(attempts++<2)throw Object.assign(Error("retry"),{code:"P2034"});return real(work);};
 assert.equal((await record(command(),f.deps)).replayed,false);assert.equal(attempts,3);
 const collision=fixture(),commit=collision.deps.db.$transaction;let collided=false;
 collision.deps.db.$transaction=async work=>{if(!collided){collided=true;throw Object.assign(Error("unique race"),{code:"P2002",meta:{target:["tenantId","personId","category","requestKey"]}});}return commit(work);};
 assert.equal((await record(command(),collision.deps)).replayed,false);
 const unexpected=fixture();let unexpectedAttempts=0;
 unexpected.deps.db.$transaction=async()=>{unexpectedAttempts++;throw Object.assign(Error("unrelated unique"),{code:"P2002",meta:{target:["id"]}});};
 await assert.rejects(record(command(),unexpected.deps));assert.equal(unexpectedAttempts,1);
 const g=fixture();let failures=0;g.deps.db.$transaction=async()=>{failures++;throw Object.assign(Error("retry"),{code:"P2034"});};
 await assert.rejects(record(command(),g.deps));assert.equal(failures,3);assert.equal(g.state.decisions.length,0);
 const h=fixture();h.tx.personConsentDecision.create=async({data})=>{h.state.decisions.push(data);throw Error("synthetic failure");};
 await assert.rejects(record(command(),h.deps),/synthetic/);assert.equal(h.state.decisions.length,0);assert.equal(h.counters.transactions,1);
});

const submission=(selections,patch={})=>{const base={...command(patch)};delete base.category;delete base.decision;return {...base,selections};};
test("all nine independently selected purposes commit once with no default grant",async()=>{
 const f=fixture(),selections=CONSENT_CATEGORIES.map((category,i)=>({category,decision:i%2?"DENIED":"GRANTED"}));
 const result=await submit(submission(selections),f.deps);
 assert.equal(result.decisions.length,9);assert.equal(f.counters.transactions,1);assert.equal(f.state.decisions.filter(d=>d.decision==="GRANTED").length,5);
 const retry=await submit(submission([...selections].reverse()),f.deps);assert.equal(retry.replayed,true);assert.equal(f.counters.creates,9);
});
test("adding removing or changing purposes under one request key is rejected",async()=>{
 const f=fixture(),selections=[{category:CONSENT_CATEGORIES[0],decision:"GRANTED"},{category:CONSENT_CATEGORIES[1],decision:"DENIED"}];
 await submit(submission(selections),f.deps);
 for(const changed of [selections.slice(0,1),[...selections,{category:CONSENT_CATEGORIES[2],decision:"DENIED"}],[{...selections[0],decision:"DENIED"},selections[1]]])
  await assert.rejects(submit(submission(changed),f.deps),/Conflicting/);
 await assert.rejects(record(command(),f.deps),/Conflicting/);assert.equal(f.state.decisions.length,2);
});
test("a failure on a later purpose rolls back every earlier purpose in the submission",async()=>{
 const f=fixture(),create=f.tx.personConsentDecision.create;
 f.tx.personConsentDecision.create=async args=>{if(f.counters.creates===1)throw Error("late purpose failure");return create(args);};
 await assert.rejects(submit(submission([{category:CONSENT_CATEGORIES[0],decision:"GRANTED"},{category:CONSENT_CATEGORIES[1],decision:"DENIED"}]),f.deps),/late purpose/);
 assert.equal(f.state.decisions.length,0);assert.equal(f.counters.transactions,1);
});
test("empty duplicate unknown and oversized purpose selections cannot create decisions",async()=>{
 for(const selections of [[],[{category:CONSENT_CATEGORIES[0],decision:"GRANTED"},{category:CONSENT_CATEGORIES[0],decision:"DENIED"}],[{category:"UNKNOWN",decision:"GRANTED"}],Array.from({length:10},()=>({category:CONSENT_CATEGORIES[0],decision:"GRANTED"}))]){
  const f=fixture();await assert.rejects(submit(submission(selections),f.deps));assert.equal(f.counters.transactions,0);
 }
});
test("retired templates accept only all-withdrawal submissions with verified evidence",async()=>{
 const f=fixture();f.state.templates[0].status="RETIRED";
 await assert.rejects(submit(submission([{category:CONSENT_CATEGORIES[0],decision:"WITHDRAWN"},{category:CONSENT_CATEGORIES[1],decision:"GRANTED"}]),f.deps));
 assert.equal(f.state.decisions.length,0);
 await submit(submission([{category:CONSENT_CATEGORIES[0],decision:"WITHDRAWN"},{category:CONSENT_CATEGORIES[1],decision:"WITHDRAWN"}]),f.deps);
 assert.equal(f.state.decisions.length,2);
});

test("transaction gates run before and after writes and exact replays",async()=>{
 const f=fixture();let calls=0;
 f.deps.validateSubmissionAccess=async(tx,c,actor)=>{calls++;assert.equal(c.tenantId,"a");assert.equal(actor.actorPersonId,"actor");assert.equal(tx,f.tx);};
 await record(command(),f.deps);assert.equal(calls,2);
 await record(command(),f.deps);assert.equal(calls,4);assert.equal(f.state.decisions.length,1);
});
test("expiry at the final gate rolls back inserts and invalid access never appends",async()=>{
 const f=fixture();let calls=0;f.deps.validateSubmissionAccess=async()=>{if(++calls===2)throw Error("verification expired");};
 await assert.rejects(record(command(),f.deps),/expired/);assert.equal(f.state.decisions.length,0);
 const g=fixture();g.deps.validateSubmissionAccess=async()=>{throw Error("revoked");};
 await assert.rejects(record(command(),g.deps),/revoked/);assert.equal(g.counters.creates,0);
});

test("receipt failure rolls back the whole choice set and replay returns the same receipt",async()=>{
 const f=fixture(),c={tenantId:"a",personId:"child",templateVersionId:"v1",wordingHash:version.wordingHash,authorityEvidenceId:"proof",requestKey:"receipt",selections:CONSENT_CATEGORIES.map(category=>({category,decision:"DENIED"}))};
 await assert.rejects(submit(c,{...f.deps,storeReceipt:async()=>{throw Error("seal unavailable");}}),/seal unavailable/);
 assert.equal(f.state.decisions.length,0);
 const calls=[];const d={...f.deps,storeReceipt:async(_tx,_command,_actor,replayed)=>{calls.push(replayed);return {receiptId:"same-receipt"};}};
 const first=await submit(c,d),replay=await submit(c,d);
 assert.equal(first.receiptId,"same-receipt");assert.equal(replay.receiptId,first.receiptId);assert.deepEqual(calls,[false,true]);assert.equal(f.state.decisions.length,9);
});

test("adapter-only serialization and deadlock aborts retry the entire atomic choice set",async()=>{
 for(const originalCode of ["40001","40P01"]){
  const f=fixture(),real=f.deps.db.$transaction;let attempts=0,gates=0;
  const error=Object.assign(Error("synthetic PostgreSQL abort"),{name:"DriverAdapterError",cause:{originalCode}});
  f.deps.validateSubmissionAccess=async()=>{gates++;};
  f.deps.db.$transaction=async work=>{++attempts;return real(async tx=>{const result=await work(tx);if(attempts===1)throw error;return result;});};
  const result=await submit(submission([{category:CONSENT_CATEGORIES[0],decision:"DENIED"},{category:CONSENT_CATEGORIES[1],decision:"WITHDRAWN"}]),f.deps);
  assert.equal(attempts,2);assert.equal(gates,4);assert.equal(result.replayed,false);
  assert.equal(f.state.decisions.length,2);assert.deepEqual(f.state.decisions.map(d=>d.sequence),[1,1]);
 }
});
test("retry never ignores a newly revoked submission gate or a non-serialization adapter error",async()=>{
 const f=fixture(),real=f.deps.db.$transaction;let attempts=0,gates=0;
 f.deps.validateSubmissionAccess=async()=>{if(++gates===3)throw Error("verification revoked");};
 f.deps.db.$transaction=async work=>{++attempts;return real(async tx=>{const result=await work(tx);if(attempts===1)throw Object.assign(Error("abort"),{name:"DriverAdapterError",cause:{originalCode:"40001"}});return result;});};
 await assert.rejects(record(command(),f.deps),/verification revoked/);
 assert.equal(attempts,2);assert.equal(f.state.decisions.length,0);
 for(const originalCode of ["25P02","23505","08006"]){
  const g=fixture();let failures=0;
  g.deps.db.$transaction=async()=>{failures++;throw Object.assign(Error("not safe to retry"),{name:"DriverAdapterError",cause:{originalCode}});};
  await assert.rejects(record(command(),g.deps),/not safe to retry/);
  assert.equal(failures,1);assert.equal(g.state.decisions.length,0);
 }
});

test("signed-in capability must still authorize exact actor inside decision and approval transactions, including replay",async()=>{
 const f=fixture();
 let revoked=false;
 f.deps.authorizeInTransaction=async(op,tx)=>{
  assert.equal(tx,f.tx);
  assert.ok(["RECORD_DECISION","APPROVE_TEMPLATE"].includes(op));
  return revoked?null:{tenantId:"a",actorPersonId:"actor"};
 };
 await record(command(),f.deps);
 revoked=true;
 await assert.rejects(record(command(),f.deps),/Consent access changed/);
 await assert.rejects(record(command({requestKey:"new-request"}),f.deps),/Consent access changed/);
 assert.equal(f.state.decisions.length,1);
 await assert.rejects(approve({tenantId:"a",templateVersionId:"v1",wordingHash:version.wordingHash},f.deps),/Consent access changed/);
 f.deps.authorizeInTransaction=async()=>({tenantId:"a",actorPersonId:"other"});
 await assert.rejects(record(command({requestKey:"another"}),f.deps),/Consent access changed/);
 assert.equal(f.state.decisions.length,1);
});
