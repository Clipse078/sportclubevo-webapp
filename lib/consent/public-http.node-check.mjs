import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/consent/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {handleConsentPublicRequest:handle}=await import("./public-http.ts");
const token=Buffer.alloc(32,9).toString("base64url"),origin="https://club.example.test";
const request=(body,patch={})=>new Request(origin+"/api/consent",{method:"POST",headers:{"origin":origin,"content-type":"application/json",...patch.headers},body:JSON.stringify(body),...Object.fromEntries(Object.entries(patch).filter(([key])=>key!=="headers"))});
function fixture(){const calls={rate:0,view:[],save:[]};return {calls,deps:{allowedOrigin:origin,throttle:async(req,hash)=>{calls.rate++;assert.notEqual(hash,token);return {allowed:true};},readView:async(tenant,value)=>{calls.view.push({tenant,value});return {synthetic:true};},submit:async(tenant,value,answers)=>{calls.save.push({tenant,value,answers});return {ok:true,privateInternal:"not exposed"};}}};}
test("valid views and saves are origin scoped private responses with minimal receipts",async()=>{
 const f=fixture(),view=await handle(request({action:"view",token}),"tenant",f.deps);assert.equal(view.status,200);
 assert.match(view.headers.get("cache-control"),/no-store/);assert.equal(view.headers.get("referrer-policy"),"no-referrer");
 const save=await handle(request({action:"submit",token,requestKey:"one",selections:[{category:"VIDEO_PUBLICATION",decision:"DENIED"}]}),"tenant",f.deps);
 assert.deepEqual(await save.json(),{ok:true});assert.equal(f.calls.save.length,1);assert.equal(f.calls.save[0].tenant,"tenant");
});
test("cross-origin missing-origin non-JSON and invalid methods never call a provider",async()=>{
 for(const patch of [{headers:{origin:"https://attacker.example"}},{headers:{origin:""}},{headers:{"content-type":"text/plain"}},{method:"GET",body:undefined}]){
  const f=fixture(),res=await handle(request({action:"view",token},patch),"tenant",f.deps);assert.notEqual(res.status,200);assert.equal(f.calls.rate,0);assert.equal(f.calls.view.length,0);
 }
});
test("strict bodies deny forged scope fields duplicate purposes unsupported states and malformed tokens",async()=>{
 for(const body of [{action:"view",token,personId:"other"},{action:"view",token:"bad"},{action:"submit",token,requestKey:"x",selections:[{category:"VIDEO_PUBLICATION",decision:"PENDING"}]},{action:"submit",token,requestKey:"x",selections:[{category:"VIDEO_PUBLICATION",decision:"GRANTED"},{category:"VIDEO_PUBLICATION",decision:"DENIED"}]}]){
  const f=fixture();assert.equal((await handle(request(body),"tenant",f.deps)).status,400);assert.equal(f.calls.rate,0);
 }
});
test("body limits count bytes without trusting the content-length header",async()=>{
 const f=fixture();const body={action:"view",token,extra:"é".repeat(9000)};
 assert.equal((await handle(request(body),"tenant",f.deps)).status,400);assert.equal(f.calls.rate,0);
 assert.equal((await handle(request({action:"view",token},{headers:{"content-length":"999999"}}),"tenant",f.deps)).status,400);
});
test("shared throttle denial and provider failures do not expose internal errors",async()=>{
 const f=fixture();f.deps.throttle=async()=>({allowed:false,retryAfterSeconds:61});const limited=await handle(request({action:"view",token}),"tenant",f.deps);
 assert.equal(limited.status,429);assert.equal(limited.headers.get("retry-after"),"61");assert.equal(f.calls.view.length,0);
 const g=fixture();g.deps.readView=async()=>{throw Error("private database details");};const failed=await handle(request({action:"view",token}),"tenant",g.deps);
 assert.equal(failed.status,503);assert.equal(JSON.stringify(await failed.json()).includes("private"),false);
});
test("unavailable verification never returns an identity projection",async()=>{
 const f=fixture();f.deps.readView=async()=>null;const res=await handle(request({action:"view",token}),"tenant",f.deps);
 assert.equal(res.status,403);assert.deepEqual(await res.json(),{ok:false,reason:"unavailable"});
});
test("refusal and withdrawal close an unavailable review while temporary errors preserve retry",async t=>{
 const {consentPublicFlowTransport}=await import("./public-flow-transport.ts");
 const {submitVerifiedConsentInvitation}=await import("./invitation-submission.ts");
 const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
 Object.defineProperty(globalThis,"window",{configurable:true,value:{location:{origin}}});
 t.after(()=>{if(prior)Object.defineProperty(globalThis,"window",prior);else delete globalThis.window;});
 const transport=consentPublicFlowTransport("/api/public/consent/tenant",token);
 const {deps}=fixture();
 let response;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  response=await handle(new Request(url,{...init,headers:{...init.headers,origin}}),"tenant",deps);
  return response.clone();
 });
 for(const decision of ["DENIED","WITHDRAWN"]){
  const answers={requestKey:"synthetic-"+decision,selections:[{category:"WEBSITE_GROUP_PHOTOS",decision}]};
  deps.submit=async()=>({ok:false,reason:"unavailable"});
  assert.deepEqual(await transport.submit(answers),{ok:false,reason:"unavailable"});
  assert.equal(response.status,403);
  deps.submit=async(tenant,value,input)=>submitVerifiedConsentInvitation(tenant,value,input,{
   now:()=>new Date(),db:{personConsentInvitationLink:{findFirst:async()=>null}},
  });
  assert.deepEqual(await transport.submit(answers),{ok:false,reason:"unavailable"});
  assert.equal(response.status,403);
  assert.deepEqual(await response.json(),{ok:false,reason:"unavailable"});
  deps.submit=async()=>{throw Error("temporary storage failure");};
  assert.deepEqual(await transport.submit(answers),{ok:false,reason:"retry"});
  assert.equal(response.status,503);
 }
});
