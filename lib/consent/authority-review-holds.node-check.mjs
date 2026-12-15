import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {readConsentAuthorityReviewHolds:read}=await import("./authority-review-holds.ts");
const row=(subject,decision)=>({invitation:{subjectPersonId:subject},reviews:decision?[{decision}]:[]});
test("25 subjects share one tenant-scoped bounded lookup preserving latest review semantics",async()=>{
 let calls=0;
 const db={personConsentAuthorityDeclaration:{findMany:async query=>{
  calls++;assert.equal(query.where.tenantId,"club");assert.equal(query.where.invitation.tenantId,"club");
  assert.equal(query.where.invitation.subjectPersonId.in.length,25);assert.equal(query.take,2501);
  assert.deepEqual(query.select.reviews.orderBy,{sequence:"desc"});assert.equal(query.select.reviews.take,1);
  return [row("p0"),row("p1","REJECTED"),row("p2","APPROVED")];
 }}};
 const result=await read(db,"club",Array.from({length:25},(_,i)=>"p"+i));
 assert.equal(calls,1);assert.equal(result.size,25);
 assert.equal(result.get("p0"),true);assert.equal(result.get("p1"),true);assert.equal(result.get("p2"),false);assert.equal(result.get("p24"),false);
});
test("a subject exceeding the legacy 100-case bound stays held even when all latest reviews approved",async()=>{
 const result=await read({personConsentAuthorityDeclaration:{findMany:async()=>[...Array.from({length:101},()=>row("large","APPROVED")),row("small","APPROVED")]}},"club",["large","small"]);
 assert.equal(result.get("large"),true);assert.equal(result.get("small"),false);
});
test("overflow holds every selected subject instead of treating truncated cases as clean",async()=>{
 const result=await read({personConsentAuthorityDeclaration:{findMany:async()=>Array.from({length:2501},()=>row("p0","APPROVED"))}},"club",["p0","p1"]);
 assert.deepEqual([...result],[["p0",true],["p1",true]]);
});
test("foreign rows and invalid scopes fail closed without querying invalid input",async()=>{
 let calls=0;const db={personConsentAuthorityDeclaration:{findMany:async()=>{calls++;return [row("foreign","APPROVED")];}}};
 await assert.rejects(()=>read(db,"club",["p0"]));assert.equal(calls,1);
 for(const [tenant,ids]of [["club",[]],["",["p0"]],["club",["bad\n"]],["club",Array.from({length:26},(_,i)=>"p"+i)]]){
  await assert.rejects(()=>read(db,tenant,ids));
 }
 assert.equal(calls,1);
});
