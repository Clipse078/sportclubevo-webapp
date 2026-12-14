import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
await import("./public-journey-service.ts");
const {handleConsentPublicJourney:handle}=await import("./public-flow-http.ts");
const token=Buffer.alloc(32,7).toString("base64url"),origin="https://club.example";
function deps(patch={}){return {allowedOrigin:origin,throttle:async()=>({allowed:true}),readView:async()=>null,submit:async()=>({ok:true}),state:async()=>({stage:"EMAIL_REQUIRED"}),sendCode:async()=>true,verifyCode:async()=>({ok:true,sessionCookie:"sce_session=opaque; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=900"}),declare:async()=>({ok:true,outcome:"REVIEW_REQUIRED"}),...patch};}
const req=(data,headers={})=>new Request(origin+"/api/consent",{method:"POST",headers:{origin,"content-type":"application/json",...headers},body:JSON.stringify({token,...data})});
test("journey verifies email without exposing cookie token to JSON",async()=>{
 const response=await handle(req({action:"verify-code",code:"123456"}),"tenant",deps());
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true});
 assert.match(response.headers.get("set-cookie"),/HttpOnly/);assert.match(response.headers.get("cache-control"),/no-store/);
});
test("journey rejects spoofed origin, extra identity fields, invalid code, oversized payload before callback",async()=>{
 let calls=0;const d=deps({verifyCode:async()=>{calls++;throw Error("must not run");}});
 for(const r of [req({action:"verify-code",code:"123456"},{origin:"https://other.example"}),req({action:"verify-code",code:"123456",personId:"injected"}),req({action:"verify-code",code:"12345"}),req({action:"send-code",padding:"x".repeat(17000)})])assert.ok((await handle(r,"tenant",d)).status>=400);
 assert.equal(calls,0);
});
test("journey refuses insecure session cookies and throttles before delivery",async()=>{
 for(const sessionCookie of ["session=raw","session=raw; HttpOnly; SameSite=Strict","session=raw; HttpOnly; Secure; SameSite=Lax"])
 assert.equal((await handle(req({action:"verify-code",code:"123456"}),"tenant",deps({verifyCode:async()=>({ok:true,sessionCookie})}))).status,403);
 let sent=false;assert.equal((await handle(req({action:"send-code"}),"tenant",deps({throttle:async()=>({allowed:false}),sendCode:async()=>{sent=true;return true;}}))).status,429);assert.equal(sent,false);
});
test("declaration routes uncertain authority to review with exact strict answers",async()=>{
 const answer={signedName:"Alex Example",basis:"UNSURE",authorityConfirmed:false,intentConfirmed:true,knownObjection:"UNSURE"};
 let actual;const response=await handle(req({action:"declare",requestKey:"declaration-1",answer}),"tenant",deps({declare:async(_r,t,_token,input)=>{actual={t,...input};return {ok:true,outcome:"REVIEW_REQUIRED"};}}));
 assert.equal(response.status,200);assert.deepEqual(actual,{t:"tenant",requestKey:"declaration-1",answer});assert.equal((await response.json()).outcome,"REVIEW_REQUIRED");
 assert.equal((await handle(req({action:"declare",requestKey:"d",answer:{...answer,subjectRights:"SATISFIED"}}),"tenant",deps())).status,400);
});
test("submit forwards receipt and never leaks provider errors",async()=>{
 const receipt={format:"test-only"};const response=await handle(req({action:"submit",requestKey:"s",selections:[{category:"WEBSITE_GROUP_PHOTOS",decision:"DENIED"}]}),"tenant",deps({submit:async()=>({ok:true,receipt})}));
 assert.deepEqual(await response.json(),{ok:true,receipt});
 const failed=await handle(req({action:"state"}),"tenant",deps({state:async()=>{throw Error("private provider detail");}}));assert.equal(failed.status,503);assert.doesNotMatch(await failed.text(),/private/);
});
