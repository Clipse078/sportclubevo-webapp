import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {authorizeConsentSessionWrite:access}=await import("./session-access.ts");
const {PERMISSIONS}=await import("../permissions/permissions.ts");
function fixture(){
 const calls={permission:[],actor:[]};
 const deps={activeTenantId:async()=>"a",resolvePermission:async(keys,tenantId)=>{calls.permission.push({keys,tenantId});return {kind:"granted",session:{user:{id:"user"}}};},loadActor:async(userId,tenantId)=>{calls.actor.push({userId,tenantId});return "person";}};
 return {calls,deps};
}
test("approval and recording use distinct explicit consent permissions",async()=>{
 assert.equal(PERMISSIONS.CONSENT_TEMPLATE_APPROVE,"consent.template.approve");assert.equal(PERMISSIONS.CONSENT_DECISION_RECORD,"consent.decision.record");
 const f=fixture();assert.deepEqual(await access("APPROVE_TEMPLATE","a",f.deps),{tenantId:"a",actorPersonId:"person"});
 await access("RECORD_DECISION","a",f.deps);
 assert.deepEqual(f.calls.permission,[{keys:[PERMISSIONS.CONSENT_TEMPLATE_APPROVE],tenantId:"a"},{keys:[PERMISSIONS.CONSENT_DECISION_RECORD],tenantId:"a"}]);
 assert.deepEqual(f.calls.actor,[{userId:"user",tenantId:"a"},{userId:"user",tenantId:"a"}]);
});
test("no active tenant or mismatched tenant cannot probe permission or person data",async()=>{
 for(const active of [null,"b"]){const f=fixture();f.deps.activeTenantId=async()=>active;
 assert.equal(await access("RECORD_DECISION","a",f.deps),null);assert.equal(f.calls.permission.length,0);assert.equal(f.calls.actor.length,0);}
});
test("missing explicit permission denies before loading private actor context",async()=>{
 for(const kind of ["unauthenticated","forbidden"]){const f=fixture();f.deps.resolvePermission=async()=>({kind});
 assert.equal(await access("APPROVE_TEMPLATE","a",f.deps),null);assert.equal(f.calls.actor.length,0);}
});
test("impersonation cannot sign or approve consent as another person",async()=>{
 const f=fixture();f.deps.resolvePermission=async()=>({kind:"granted",session:{user:{id:"real",effectiveUserId:"other"}}});
 assert.equal(await access("RECORD_DECISION","a",f.deps),null);assert.equal(f.calls.actor.length,0);
});
test("missing linked active person or active membership fails closed",async()=>{
 const f=fixture();f.deps.loadActor=async()=>null;assert.equal(await access("APPROVE_TEMPLATE","a",f.deps),null);
});
test("unknown operations fail closed and every invocation rechecks live dependencies",async()=>{
 const f=fixture();assert.equal(await access("UNKNOWN","a",f.deps),null);assert.equal(f.calls.permission.length,0);
 await access("RECORD_DECISION","a",f.deps);f.deps.resolvePermission=async()=>({kind:"forbidden"});
 assert.equal(await access("RECORD_DECISION","a",f.deps),null);assert.equal(f.calls.actor.length,1);
});

test("link issuance uses its dedicated permission without substituting approval or member manage",async()=>{
 const f=fixture();assert.equal(PERMISSIONS.CONSENT_LINK_ISSUE,"consent.link.issue");
 await access("ISSUE_LINK","a",f.deps);assert.deepEqual(f.calls.permission,[{keys:[PERMISSIONS.CONSENT_LINK_ISSUE],tenantId:"a"}]);
});

test("authority verification requires its own explicit permission",async()=>{
 const f=fixture();await access("VERIFY_AUTHORITY","a",f.deps);
 assert.deepEqual(f.calls.permission,[{keys:[PERMISSIONS.CONSENT_EVIDENCE_VERIFY],tenantId:"a"}]);
});

test("authority policy approval uses explicit template approval permission",async()=>{
 const f=fixture();await access("APPROVE_AUTHORITY_POLICY","a",f.deps);
 assert.deepEqual(f.calls.permission,[{keys:[PERMISSIONS.CONSENT_TEMPLATE_APPROVE],tenantId:"a"}]);
});
