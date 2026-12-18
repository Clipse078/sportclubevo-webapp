import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){
 if(c.parentURL?.endsWith("/public-flow-transport.ts")&&s==="./receipt-json")return next(new URL(s+".ts",c.parentURL).href,c);
 return next(s,c);
}});
const {consentPublicFlowTransport}=await import("./public-flow-transport.ts");
const receipt=JSON.parse(readFileSync(new URL("./fixtures/deployed-synthetic-receipt-20261216.json",import.meta.url),"utf8"));
const answers={requestKey:receipt.payload.requestKey,selections:[...receipt.payload.choices].reverse()};
const token="a".repeat(43);
function setup(t){
 const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
 Object.defineProperty(globalThis,"window",{configurable:true,value:{location:{origin:"https://synthetic.invalid"}}});
 t.after(()=>{if(prior)Object.defineProperty(globalThis,"window",prior);else delete globalThis.window;});
 return consentPublicFlowTransport("/api/public/consent/"+encodeURIComponent(receipt.payload.tenantId),token);
}
test("stalled submit aborts after 30 seconds and retry preserves the request",async t=>{
 const transport=setup(t),calls=[];
 t.mock.timers.enable({apis:["setTimeout"]});
 t.mock.method(globalThis,"fetch",async(_url,options)=>{
  calls.push(options);
  if(calls.length===1)return new Promise((_resolve,reject)=>options.signal.addEventListener("abort",()=>reject(new Error("aborted")),{once:true}));
  return {ok:true,json:async()=>({ok:true,receipt})};
 });
 const stalled=transport.submit(answers);
 const rejected=assert.rejects(stalled,/aborted/);
 t.mock.timers.tick(29999);assert.equal(calls[0].signal.aborted,false);
 t.mock.timers.tick(1);await rejected;
 assert.equal((await transport.submit(answers)).ok,true);
 assert.equal(calls[0].body,calls[1].body);
 assert.equal(calls[1].signal.aborted,false);
 t.mock.timers.tick(30000);assert.equal(calls[1].signal.aborted,false);
});
test("timeout remains active while response body is pending",async t=>{
 const transport=setup(t);
 t.mock.timers.enable({apis:["setTimeout"]});
 t.mock.method(globalThis,"fetch",async(_url,{signal})=>({ok:true,json:()=>new Promise((_resolve,reject)=>signal.addEventListener("abort",()=>reject(Error("body aborted")),{once:true}))}));
 const pending=transport.sendCode();const rejected=assert.rejects(pending,/body aborted/);
 await Promise.resolve();t.mock.timers.tick(30000);await rejected;
});
test("null responses fail closed and completed requests clear their timer",async t=>{
 const transport=setup(t);let signal;
 t.mock.timers.enable({apis:["setTimeout"]});
 t.mock.method(globalThis,"fetch",async(_url,options)=>{signal=options.signal;return {ok:true,json:async()=>null};});
 assert.equal(await transport.sendCode(),false);
 t.mock.timers.tick(30000);assert.equal(signal.aborted,false);
});
test("damaged or mismatched downloads keep the same submission retryable",async t=>{
 const transport=setup(t),bodies=[];
 let current;
 t.mock.method(globalThis,"fetch",async(_url,options)=>{
  bodies.push(options.body);
  return {ok:true,json:async()=>({ok:true,receipt:current})};
 });
 for(const damage of [
  r=>delete r.payload,r=>delete r.signature,r=>r.signature+="=",r=>r.payloadHash="",
  r=>r.payload.tenantId="other",r=>r.payload.requestKey="earlier",
  r=>r.payload.submittedAt="invalid",r=>r.payload.subjectName={},
  r=>delete r.payload.authority,r=>r.payload.choices.pop(),
  r=>r.payload.template.wording.purposes.reverse(),r=>r.payload.actorName+=" altered",r=>r.payloadHash="0".repeat(64),
  r=>r.payload.choices[1]=r.payload.choices[0],r=>r.payload.choices[0].decision="WITHDRAWN",
 ]){
  current=structuredClone(receipt);damage(current);
  assert.deepEqual(await transport.submit(answers),{ok:false,reason:"retry"});
 }
 current=receipt;
 assert.deepEqual(await transport.submit(answers),{ok:true,receipt});
 assert.equal(new Set(bodies).size,1);
});
test("an intact receipt for a different request, tenant or choice set cannot replace this review",async t=>{
 const transport=setup(t);
 t.mock.method(globalThis,"fetch",async()=>({ok:true,json:async()=>({ok:true,receipt})}));
 const retry={ok:false,reason:"retry"};
 assert.deepEqual(await transport.submit({...answers,requestKey:"other"}),retry);
 const other=consentPublicFlowTransport("/api/public/consent/other",token);
 assert.deepEqual(await other.submit(answers),retry);
 const selections=structuredClone(answers.selections);
 selections[0].decision="WITHDRAWN";
 assert.deepEqual(await transport.submit({...answers,selections}),retry);
});

test("unsigned envelope additions and invalid key identifiers preserve the original download retry",async t=>{
 const transport=setup(t),bodies=[];
 let current;
 t.mock.method(globalThis,"fetch",async(_url,options)=>{
  bodies.push(options.body);
  return {ok:true,json:async()=>({ok:true,receipt:current})};
 });
 for(const patch of [{publicKey:"untrusted"},{downloadUrl:"https://synthetic.invalid"},{keyId:"bad id"},{keyId:"a".repeat(81)}]){
  current={...receipt,...patch};
  const result=await transport.submit(answers);
  assert.equal(result.ok,false);
  assert.equal(result.reason,"retry");
 }
 current=Object.fromEntries(Object.entries(receipt).reverse());
 assert.deepEqual(await transport.submit(answers),{ok:true,receipt});
 assert.equal(new Set(bodies).size,1);
});
