import {test} from "node:test";import assert from "node:assert/strict";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {checkConsentProviderDelivery:check}=await import("./provider-delivery-check.ts");
const id="4ef9a417-02e9-4d39-ad75-9611e0fcc33c",other="37e4414c-5e25-4dbc-a071-43552a4bd53b",recipient="alex@example.invalid";
function fixture(event="delivered"){
 const calls=[];let suppression={status:404,data:{message:"Suppression not found"}},email={object:"email",id,to:[recipient],cc:[],bcc:[],last_event:event,html:"private #token=secret"};
 const deps={enabled:true,apiKey:"synthetic-read-key",fetch:async(url,options)=>{calls.push({url,options});const response=url.includes("/suppressions/")?suppression:{status:200,data:{...email,id:url.split("/").at(-1)}};return new Response(JSON.stringify(response.data),{status:response.status});}};
 return {calls,deps,email,setSuppression:value=>{suppression=value;}};
}
test("only confirmed delivery states with clear suppression permit a reminder",async()=>{for(const event of ["delivered","opened","clicked"]){const f=fixture(event),r=await check({recipient,messageIds:[id]},f.deps);assert.equal(r.status,"ALLOWED");assert.ok(!JSON.stringify(r).includes("secret"));for(const call of f.calls){assert.ok(call.url.startsWith("https://api.resend.com/"));assert.equal(call.options.method,"GET");assert.equal(call.options.redirect,"error");assert.equal(call.options.cache,"no-store");}}});
test("bounces complaints failures cancellations and suppressions block delivery",async()=>{for(const event of ["bounced","complained","suppressed","failed","canceled"])assert.equal((await check({recipient,messageIds:[id]},fixture(event).deps)).status,"BLOCKED");const f=fixture();f.setSuppression({status:200,data:{object:"suppression",email:recipient,origin:"manual"}});assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,"BLOCKED");assert.equal(f.calls.length,1);});
test("sent queued delayed scheduled and unknown events do not prove delivery",async()=>{for(const event of ["sent","queued","delivery_delayed","scheduled","new-event",null])assert.equal((await check({recipient,messageIds:[id]},fixture(event).deps)).status,"UNKNOWN");});
test("permission failures rate limits malformed absence and transient fetch failure never allow sending",async()=>{for(const status of [401,403,404,429,500]){const f=fixture();f.setSuppression({status,data:{message:"not a confirmed suppression lookup"}});assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,"UNKNOWN");}const f=fixture();f.deps.fetch=async()=>{throw Error("private provider response");};assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,"UNKNOWN");});
test("recipient mismatch multiple recipients or inconsistent message identity fail closed",async()=>{for(const to of [["other@example.invalid"],[recipient,"other@example.invalid"],[]]){const f=fixture();f.email.to=to;assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,"UNKNOWN");}const f=fixture();f.deps.fetch=async url=>new Response(JSON.stringify(url.includes("/suppressions/")?{message:"Suppression not found"}:{object:"email",id:other,to:[recipient],cc:[],bcc:[],last_event:"delivered"}),{status:url.includes("/suppressions/")?404:200});assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,"UNKNOWN");});
test("disabled missing credentials and unsafe provider IDs never perform a request",async()=>{for(const patch of [{enabled:false},{apiKey:undefined}]){const f=fixture();assert.equal((await check({recipient,messageIds:[id]},{...f.deps,...patch})).status,"UNKNOWN");assert.equal(f.calls.length,0);}const f=fixture();for(const ids of [[],["../../other"],[id,other,id],[[id]],Array(2),null])assert.equal((await check({recipient,messageIds:ids},f.deps)).status,"UNKNOWN");assert.equal(f.calls.length,0);});
test("the latest reminder must also pass provider verification",async()=>{const f=fixture();f.deps.fetch=async url=>new Response(JSON.stringify(url.includes("/suppressions/")?{message:"Suppression not found"}:{object:"email",id:url.split("/").at(-1),to:[recipient],cc:[],bcc:[],last_event:url.endsWith(other)?"complained":"delivered"}),{status:url.includes("/suppressions/")?404:200});assert.equal((await check({recipient,messageIds:[id,other]},f.deps)).status,"BLOCKED");});
const {checkStoredConsentReminderDelivery:stored}=await import("./provider-delivery-service.ts");
test("stored message IDs are tenant-scoped and caller-supplied IDs are never accepted",async()=>{let queried=0;const db={personConsentInvitationLink:{findFirst:async({where})=>where.tenantId==="club"?{responder:{email:recipient}}:null},consentInvitationDelivery:{findFirst:async({where})=>{assert.equal(where.tenantId,"club");return {providerMessageId:where.reminderOfInvitationId===null?id:other};}}},deps={db,check:async input=>{queried++;assert.deepEqual(input.messageIds,[id,other]);return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};}};assert.equal((await stored({tenantId:"club",originalInvitationId:"original",recipient},deps)).status,"ALLOWED");assert.equal((await stored({tenantId:"foreign",originalInvitationId:"original",recipient},deps)).status,"UNKNOWN");assert.equal(queried,1);assert.equal((await stored({tenantId:"club",originalInvitationId:"original",recipient:"changed@example.invalid"},deps)).status,"UNKNOWN");assert.equal(queried,1);});
test("array-valued provider events are unconfirmed even if they contain a known status",async()=>{
 for(const event of [["delivered"],["opened"],[["clicked"]],["bounced"]]){
  assert.equal((await check({recipient,messageIds:[id]},fixture(event).deps)).status,"UNKNOWN");
 }
});

for(const field of ["cc","bcc"]){
 test(`a ${field} copy or incomplete recipient evidence holds the original and the latest reminder`,async()=>{
  for(const value of [["copy@example.invalid"],[recipient],null,undefined,"unexpected",{}]){
   for(const target of [id,other]){
    const f=fixture();
    const normal=f.deps.fetch;
    f.deps.fetch=async(url,options)=>{
     const response=await normal(url,options);
     if(!url.endsWith(target))return response;
     return Response.json({...await response.json(),[field]:value});
    };
    const result=await check({recipient,messageIds:[id,other]},f.deps);
    assert.deepEqual(result,{status:"UNKNOWN",reason:"PROVIDER_RECIPIENT_REVIEW"});
    assert.equal(f.calls.length,target===id?2:3);
   }
  }
 });
}

test("the original and latest reminder cannot share one provider message",async()=>{
 for(const latest of [id,id.toUpperCase()]){
  const f=fixture();
  const db={
   personConsentInvitationLink:{findFirst:async()=>({responder:{email:recipient}})},
   consentInvitationDelivery:{findFirst:async({where})=>({providerMessageId:where.reminderOfInvitationId===null?id:latest})},
  };
  const result=await stored({tenantId:"club",originalInvitationId:"original",recipient},{db,check:input=>check(input,f.deps)});
  assert.deepEqual(result,{status:"UNKNOWN",reason:"PROVIDER_RECORD_REVIEW"});
  assert.equal(f.calls.length,0);
 }
});

test("separate records still require two delivery checks after a single suppression check",async()=>{
 const f=fixture();
 const result=await check({recipient,messageIds:[id,other]},f.deps);
 assert.deepEqual(result,{status:"ALLOWED",reason:"PROVIDER_CONFIRMED"});
 assert.equal(f.calls.length,3);
 assert.ok(f.calls[1].url.endsWith(id));
 assert.ok(f.calls[2].url.endsWith(other));
});

test("oversized declared provider response is rejected before interpreting a valid-looking absence",async()=>{
 const f=fixture(),normal=f.deps.fetch;
 f.deps.fetch=async(url,options)=>url.includes("/suppressions/")?new Response(JSON.stringify({message:"Suppression not found"}),{status:404,headers:{"content-length":"262145"}}):normal(url,options);
 assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,"UNKNOWN");
 assert.equal(f.calls.length,0);
});
test("oversized chunked response is cancelled without consuming the entire provider body",async()=>{
 const f=fixture();let pulls=0,cancelled=false;
 f.deps.fetch=async()=>new Response(new ReadableStream({
  pull(controller){if(++pulls===12)controller.close();else controller.enqueue(new Uint8Array(65536));},
  cancel(){cancelled=true;}
 }),{status:404});
 assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,"UNKNOWN");
 assert.equal(cancelled,true);assert.ok(pulls<12);
});
test("malformed UTF-8 in an otherwise valid-looking suppression response cannot prove absence",async()=>{
 const f=fixture(),normal=f.deps.fetch;
 const prefix=Buffer.from('{"message":"Suppression not found","extra":"'),suffix=Buffer.from('"}');
 f.deps.fetch=async(url,options)=>url.includes("/suppressions/")?new Response(Buffer.concat([prefix,Buffer.from([0xff]),suffix]),{status:404}):normal(url,options);
 assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,"UNKNOWN");
 assert.equal(f.calls.length,0);
});
test("valid split UTF-8 responses at the byte limit preserve exact delivery safeguards",async()=>{
 const f=fixture(),normal=f.deps.fetch;
 const json=JSON.stringify({message:"Suppression not found",extra:"é"}),bytes=Buffer.from(json,"utf8"),split=bytes.indexOf(0xc3)+1;
 assert.ok(split>0);
 f.deps.fetch=async(url,options)=>{
  if(!url.includes("/suppressions/"))return normal(url,options);
  const padding=Buffer.alloc(262144-bytes.length,0x20);
  return new Response(new ReadableStream({start(controller){controller.enqueue(bytes.subarray(0,split));controller.enqueue(bytes.subarray(split));controller.enqueue(padding);controller.close();}}),{status:404,headers:{"content-length":"262144"}});
 };
 assert.deepEqual(await check({recipient,messageIds:[id,other]},f.deps),{status:"ALLOWED",reason:"PROVIDER_CONFIRMED"});
 assert.equal(f.calls.length,2);
});


test("conflicting repeated suppression members cannot prove absence",async()=>{
 const f=fixture(),normal=f.deps.fetch;
 f.deps.fetch=async(url,options)=>url.includes("/suppressions/")?new Response('{"message":"Other error","m\\u0065ssage":"Suppression not found"}',{status:404}):normal(url,options);
 assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,"UNKNOWN");assert.equal(f.calls.length,0);
});
test("conflicting original or latest delivery fields including escaped member names never allow reminders",async()=>{
 for(const target of [id,other])for(const prefix of ['"t\\u006f":["other@example.invalid"],','"cc":["copy@example.invalid"],','"bcc":["copy@example.invalid"],','"last_event":"complained",','"id":"other",']){
  const f=fixture(),normal=f.deps.fetch;
  f.deps.fetch=async(url,options)=>{
   const r=await normal(url,options);if(!url.endsWith(target))return r;
   const json=await r.text();return new Response('{'+prefix+json.slice(1),{status:200});
  };
  assert.equal((await check({recipient,messageIds:[id,other]},f.deps)).status,"UNKNOWN");
  assert.equal(f.calls.length,target===id?2:3);
 }
});
test("unique nested objects and quoted text are valid while duplicate nested keys are ambiguous",async()=>{
 for(const [extra,want] of [['"extra":[{"code":1},{"code":2},{"text":"{\\"message\\":\\"not a member\\"}"}]','ALLOWED'],['"extra":{"code":1,"c\\u006fde":2}','UNKNOWN']]){
  const f=fixture(),normal=f.deps.fetch;
  f.deps.fetch=async(url,options)=>url.includes("/suppressions/")?new Response('{"message":"Suppression not found",'+extra+'}',{status:404}):normal(url,options);
  assert.equal((await check({recipient,messageIds:[id]},f.deps)).status,want);
 }
});

test("invalid requested and stored mailboxes cannot match as two null identities or invoke evidence checker",async()=>{
 let reads=0,checks=0;
 const db={
  personConsentInvitationLink:{findFirst:async()=>{reads++;return {responder:{email:"invalid"}};}},
  consentInvitationDelivery:{findFirst:async()=>{reads++;return {providerMessageId:id};}},
 };
 const deps={db,check:async()=>{checks++;return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};}};
 for(const invalid of ["","invalid","bad address@example.invalid",null]){
  assert.deepEqual(await stored({tenantId:"club",originalInvitationId:"original",recipient:invalid},deps),{status:"UNKNOWN",reason:"PROVIDER_RECORD_REVIEW"});
 }
 assert.equal(reads,0);assert.equal(checks,0);
 // Valid requested address still requires a currently valid stored mailbox.
 assert.equal((await stored({tenantId:"club",originalInvitationId:"original",recipient},deps)).status,"UNKNOWN");
 assert.equal(reads,1);assert.equal(checks,0);
});

test("stored evidence canonicalizes only the domain and retains distinct mailbox local parts",async()=>{
 let checks=0,reads=0;
 const db={
  personConsentInvitationLink:{findFirst:async()=>{reads++;return {responder:{email:"Alex@EXAMPLE.INVALID"}};}},
  consentInvitationDelivery:{findFirst:async({where})=>where.reminderOfInvitationId===null?{providerMessageId:id}:null},
 };
 const deps={db,check:async input=>{checks++;assert.deepEqual(input,{recipient:"Alex@example.invalid",messageIds:[id]});return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};}};
 assert.equal((await stored({tenantId:"club",originalInvitationId:"original",recipient:"alex@example.invalid"},deps)).status,"UNKNOWN");
 assert.equal(checks,0);
 assert.equal((await stored({tenantId:"club",originalInvitationId:"original",recipient:"Alex@EXAMPLE.INVALID"},deps)).status,"ALLOWED");
 assert.equal(reads,2);assert.equal(checks,1);
});

test("unusable stored provider identifiers never reach even an overly permissive evidence checker",async()=>{
 for(const [source,latest] of [
  ["not-a-provider-id",null],["../../different-path",null],[id,"not-a-provider-id"],
  [id,id],[id,id.toUpperCase()],[" "+id,null],[id,other+" "],
 ]){
  let checks=0;
  const db={
   personConsentInvitationLink:{findFirst:async()=>({responder:{email:recipient}})},
   consentInvitationDelivery:{findFirst:async({where})=>where.reminderOfInvitationId===null?{providerMessageId:source}:latest===null?null:{providerMessageId:latest}},
  };
  const result=await stored({tenantId:"club",originalInvitationId:"original",recipient},{db,check:async()=>{checks++;return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};}});
  assert.deepEqual(result,{status:"UNKNOWN",reason:"PROVIDER_RECORD_REVIEW"},JSON.stringify([source,latest]));
  assert.equal(checks,0);
 }
});

test("stored original and latest distinct valid provider identifiers reach the checker unchanged",async()=>{
 for(const latest of [null,other.toUpperCase()]){
  let checks=0;
  const db={
   personConsentInvitationLink:{findFirst:async()=>({responder:{email:recipient}})},
   consentInvitationDelivery:{findFirst:async({where})=>where.reminderOfInvitationId===null?{providerMessageId:id}:latest===null?null:{providerMessageId:latest}},
  };
  const result=await stored({tenantId:"club",originalInvitationId:"original",recipient},{db,check:async input=>{checks++;assert.deepEqual(input,{recipient,messageIds:latest?[id,latest]:[id]});return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};}});
  assert.equal(result.status,"ALLOWED");assert.equal(checks,1);
 }
});

test("missing or expired provider message evidence cannot authorize a reminder",async()=>{
 for(const target of [id,other]){
  for(const status of [404,410]){
   for(const body of [{message:"Email not found"},{object:"email",id:target,to:[recipient],cc:[],bcc:[],last_event:"delivered"}]){
    const f=fixture(),normal=f.deps.fetch;
    f.deps.fetch=async(url,options)=>{
     const result=await normal(url,options);
     return url.endsWith(target)?Response.json(body,{status}):result;
    };
    const result=await check({recipient,messageIds:[id,other]},f.deps);
    assert.deepEqual(result,{status:"UNKNOWN",reason:"PROVIDER_UNAVAILABLE"});
    // A delivered later message cannot stand in for an unavailable original.
    assert.equal(f.calls.length,target===id?2:3);
    assert.ok(f.calls.every(call=>call.options.method==="GET"));
   }
  }
 }
});
