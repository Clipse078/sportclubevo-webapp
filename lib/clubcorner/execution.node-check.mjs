import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&(s.startsWith("./")||s.startsWith("../"))&&!/\.(mjs|js|ts)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {clubcornerAcceptancePolicy:policy}=await import("./acceptance-policy.ts");
const {reviewClubcornerExecution:run}=await import("./review-execution.ts");
const {buildReviewedClubcornerGraph:build}=await import("./build-reviewed-graph.ts");
const {createHash}=await import("node:crypto");
const tenant="tenant-a",digest="a".repeat(64),confirmation="b".repeat(64);
const env=()=>({VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"feature/clubcorner-consent",SCE_CLUBCORNER_ACCEPTANCE_ENABLED:"true",DATABASE_URL:"postgresql://test:test@ep-qa.eu.neon.tech/sce_clubcorner_acceptance_ci",SCE_CLUBCORNER_ACCEPTANCE_TARGET:JSON.stringify({tenantId:tenant,clubNumber:"3502",databaseHost:"ep-qa.eu.neon.tech",databaseName:"sce_clubcorner_acceptance_ci"})});
const member=()=>({personId:"001",firstName:"Synthetic",lastName:"Person",birthDate:"2000-01-01",player:{active:false},trainer:{active:false},staff:{active:false},functionary:{active:false},referee:{active:false},miniReferee:{active:false},membership:{active:true,type:"Supporter",since:"2020-01-01"},guardians:[]});
const inspection=()=>({preview:{summary:{newPeople:1,existingPeople:0,reviewPeople:0},unresolvedPlayerCount:0},source:{prepared:{entries:[{member:member(),playerRows:[],assignments:[],unresolved:[]}],unresolvedPlayers:[]},detailChoices:{membershipTypes:[{source:"Supporter",target:"PASSIVE_MEMBER"}],membershipStarts:[],guardians:[]},roleChoices:[]}});
const setup=(patch={})=>{
 const calls=[],data=inspection();let reads=0;
 const deps={authorize:async()=>({tenantId:tenant,actorUserId:"actor",today:"2026-12-14"}),policy:()=>({enabled:true,clubNumber:"3502"}),inspect:async(_id,read)=>{await read();return data;},loadSnapshot:async()=>{throw Error("not used by stub");},persist:async(context,graph,value)=>{calls.push({context,graph,value});return {digest,committed:Boolean(value),replayed:false,issues:[],people:1};},...patch};
 return {deps,data,calls,read:async()=>{reads++;return {members:Uint8Array.of(1),players:Uint8Array.of(2)};},reads:()=>reads};
};
test("acceptance execution is disabled by default and exposes only a bound source number",()=>{
 assert.deepEqual(policy({},tenant),{enabled:false});assert.deepEqual(policy(env(),tenant),{enabled:true,clubNumber:"3502"});
 assert.deepEqual(Object.keys(policy(env(),tenant)).sort(),["clubNumber","enabled"]);
});
test("production other branches tenants and database bindings cannot enable execution",()=>{
 for(const patch of [{VERCEL_ENV:"production"},{VERCEL_ENV:"development"},{VERCEL_GIT_COMMIT_REF:"STAGE"},{SCE_CLUBCORNER_ACCEPTANCE_ENABLED:"1"},{DATABASE_URL:"postgresql://test:test@ep-other.eu.neon.tech/sce_clubcorner_acceptance_ci"},{DATABASE_URL:"postgresql://test:test@ep-qa.eu.neon.tech/neondb"},{DATABASE_URL:"https://ep-qa.eu.neon.tech/sce_clubcorner_acceptance_ci"}])assert.deepEqual(policy({...env(),...patch},tenant),{enabled:false});
 assert.deepEqual(policy(env(),"foreign"),{enabled:false});
 assert.deepEqual(policy({...env(),SCE_CLUBCORNER_ACCEPTANCE_TARGET:"{"},tenant),{enabled:false});
});
test("authorization and acceptance policy precede all uploaded files and worker reads",async()=>{
 for(const patch of [{authorize:async()=>null},{authorize:async()=>({tenantId:"foreign",actorUserId:"actor"})},{policy:()=>({enabled:false})}]){
  const s=setup(patch);await assert.rejects(run(tenant,s.read,"",s.deps));assert.equal(s.reads(),0);assert.equal(s.calls.length,0);
 }
});
test("review without confirmation never invokes a confirmed worker write",async()=>{
 const s=setup(),result=await run(tenant,s.read,"",s.deps);assert.equal(result.committed,false);assert.equal(result.digest,digest);assert.deepEqual(s.calls.map(c=>c.value),[""]);
 assert.equal(s.calls[0].context.actorUserId,"actor");assert.equal(s.calls[0].context.clubNumber,"3502");
});
test("confirmation re-reads source data and binds writes to the exact reviewed digest",async()=>{
 const s=setup();await run(tenant,s.read,"",s.deps);const result=await run(tenant,s.read,digest,s.deps);
 assert.equal(s.reads(),2);assert.equal(result.committed,true);assert.deepEqual(s.calls.map(c=>c.value),["","",digest]);
});
test("stale or malformed confirmation cannot reach a confirmed write",async()=>{
 const s=setup();await assert.rejects(run(tenant,s.read,confirmation,s.deps),/Stale/);assert.deepEqual(s.calls.map(c=>c.value),[""]);
 await assert.rejects(run(tenant,s.read,"not-a-digest",s.deps),/Invalid/);assert.equal(s.reads(),1);
});
test("preview or canonical worker issues block confirmation",async()=>{
 const s=setup();s.data.preview.summary.reviewPeople=1;const result=await run(tenant,s.read,digest,s.deps);assert.equal(result.committed,false);assert.equal(result.issueCount,1);assert.deepEqual(s.calls.map(c=>c.value),[""]);
 const t=setup({persist:async()=>({digest,committed:false,replayed:false,issues:[{personId:"001",reason:"stale-target"}],people:1})});assert.equal((await run(tenant,t.read,digest,t.deps)).committed,false);
});
test("exact committed replay recovers a lost response despite post-import guardian name matches",async()=>{
 const s=setup({persist:async()=>({digest,committed:true,replayed:true,issues:[],people:1})});s.data.preview.summary.reviewPeople=1;
 const result=await run(tenant,s.read,digest,s.deps);assert.equal(result.committed,true);assert.equal(result.replayed,true);assert.equal(result.issueCount,0);
});
test("revoked permission on confirmation is checked before re-opening files",async()=>{
 const s=setup();await run(tenant,s.read,"",s.deps);s.deps.authorize=async()=>null;
 await assert.rejects(run(tenant,s.read,digest,s.deps),/denied/);assert.equal(s.reads(),1);assert.equal(s.calls.length,1);
});
test("server graph preserves explicit dates roles original guardian slots and independent capacities",()=>{
 const s=inspection(),entry=s.source.prepared.entries[0];
 entry.member.trainer={active:true};entry.member.functionary={active:true,function:"Committee"};
 entry.assignments=[{kind:"trainer",targetId:"season-team"}];entry.unresolved=[{kind:"functionary",source:"Committee",reason:"unmapped"}];
 s.source.roleChoices=[{kind:"trainer",source:"",role:"ASSISTANT"},{kind:"functionary",source:"Committee",orgUnitId:"unit",functionKey:"VORSTANDSMITGLIED"}];
 s.source.detailChoices.membershipStarts=[{personId:"001",startsAt:"2021-08-01"}];s.source.detailChoices.guardians=[{personId:"001",slot:2,guardianPersonId:"parent"}];
 const graph=build(s.source);assert.equal(graph.entries[0].member.membership.since,"2021-08-01");assert.equal(entry.member.membership.since,"2020-01-01");
 assert.deepEqual(graph.entries[0].staff,[{kind:"trainer",teamSeasonId:"season-team",role:"ASSISTANT"}]);assert.equal(graph.entries[0].functions[0].functionKey,"VORSTANDSMITGLIED");assert.equal(graph.entries[0].guardianResolutions[0].slot,2);
});
test("unresolved source assignments and competing pass numbers cannot become an execution graph",()=>{
 for(const alter of [s=>s.prepared.unresolvedPlayers.push({}),s=>s.prepared.entries[0].unresolved.push({kind:"player",reason:"unmapped"}),s=>s.prepared.entries[0].playerRows.push({passNumber:"1"},{passNumber:"2"}),s=>{s.prepared.entries[0].member.trainer={active:true};}]){
  const s=inspection().source;alter(s);assert.throws(()=>build(s),/Unresolved/);
 }
});
test("live file pinning precedes persistence and is repeated on confirmation",async()=>{const members=new TextEncoder().encode("members"),players=new TextEncoder().encode("players"),hash=value=>createHash("sha256").update(value).digest("hex");const s=setup({policy:()=>({enabled:true,clubNumber:"3502",sourceDigests:{members:hash(members),players:hash(players)}})});await run(tenant,async()=>({members,players}),"",s.deps);assert.equal(s.calls.length,1);await assert.rejects(run(tenant,async()=>({members:new TextEncoder().encode("changed"),players}),digest,s.deps),/approval mismatch/);assert.equal(s.calls.length,1);assert.equal((await run(tenant,async()=>({members,players}),digest,s.deps)).committed,true);});
