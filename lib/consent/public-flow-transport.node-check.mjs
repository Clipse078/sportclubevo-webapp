import {test} from "node:test";
import assert from "node:assert/strict";
import {consentPublicFlowTransport} from "./public-flow-transport.ts";
const token="a".repeat(43);
function setup(t){
 const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
 Object.defineProperty(globalThis,"window",{configurable:true,value:{location:{origin:"https://synthetic.invalid"}}});
 t.after(()=>{if(prior)Object.defineProperty(globalThis,"window",prior);else delete globalThis.window;});
 return consentPublicFlowTransport("/api/public/consent/synthetic",token);
}
test("stalled submit aborts after 30 seconds and retry preserves the request",async t=>{
 const transport=setup(t),calls=[];
 t.mock.timers.enable({apis:["setTimeout"]});
 t.mock.method(globalThis,"fetch",async(_url,options)=>{
  calls.push(options);
  if(calls.length===1)return new Promise((_resolve,reject)=>options.signal.addEventListener("abort",()=>reject(new Error("aborted")),{once:true}));
  return {ok:true,json:async()=>({ok:true,receipt:{synthetic:true}})};
 });
 const answers={requestKey:"same-request",selections:[{category:"WEBSITE_GROUP_PHOTOS",decision:"DENIED"}]};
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
