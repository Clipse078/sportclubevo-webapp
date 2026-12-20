import {test} from "node:test";import assert from "node:assert/strict";import {generateKeyPairSync,randomBytes} from "node:crypto";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {readLiveConsentVerificationRegistry:registry}=await import("./live-verification-keys.ts");
const {handleConsentVerificationKeys:handle}=await import("./verification-keys.ts");
const {inspectConsentReleaseConfiguration:inspect}=await import("./release-readiness.ts");
const {privateKey,publicKey}=generateKeyPairSync("ed25519"),publicPem=publicKey.export({type:"spki",format:"pem"}).toString(),privatePem=privateKey.export({type:"pkcs8",format:"pem"}).toString(),origin="https://club.example";
function environment(){return {NODE_ENV:"production",VERCEL_ENV:"production",SCE_CONSENT_LIVE_TENANTS:JSON.stringify({club:{origin,policyVersionId:"authority",policyWordingHash:"a".repeat(64),templateVersionId:"media",templateWordingHash:"b".repeat(64),approvalReference:"Synthetic review"}}),SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({retained:publicPem}),SCE_CONSENT_LIVE_SIGNING_KEY_ID:"retained",SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY:privatePem,SCE_CONSENT_LIVE_CODE_SECRET:randomBytes(32).toString("base64"),SCE_CONSENT_INVITATION_KEY_ID:"outbox",SCE_CONSENT_INVITATION_KEYS:JSON.stringify({outbox:randomBytes(32).toString("base64")}),SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS:"604800",SCE_CONSENT_REMINDER_MAX_COUNT:"2",RESEND_API_KEY:"SYNTHETIC-SECRET-NOT-FOR-NETWORK",EMAIL_FROM:"Club <club@example.invalid>"};}
test("production receipt keys remain published when collection and sending are paused",async()=>{
 const env=environment();delete env.SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY;
 const response=handle(new Request(origin+"/api/keys"),"club",env);assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"private, no-store");
 const value=await response.json();assert.deepEqual(value,{format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId:"club",keys:[{keyId:"retained",publicKey:publicPem}]});
 assert.equal(JSON.stringify(value).includes("PRIVATE"),false);assert.equal(JSON.stringify(value).includes("SYNTHETIC-SECRET"),false);
});
test("publication is bound to production exact tenant exact origin and approved target shape",()=>{
 for(const [tenant,url,patch] of [["foreign",origin,{}],["club","https://foreign.example",{}],["club",origin,{VERCEL_ENV:"preview"}],["sce-consent-test-fixture",origin,{}],["club",origin,{SCE_CONSENT_LIVE_TENANTS:JSON.stringify({club:{origin}})}]]){
 assert.equal(handle(new Request(url+"/api/keys"),tenant,{...environment(),...patch}).status,404);}
});
test("private keys malformed public keys unknown algorithms and oversized registries are rejected",()=>{
 const rsa=generateKeyPairSync("rsa",{modulusLength:2048}).publicKey.export({type:"spki",format:"pem"}).toString();
 for(const raw of [{retained:privatePem},{retained:"bad"},{retained:rsa},{},Array(2).fill(publicPem),Object.fromEntries(Array.from({length:21},(_,i)=>["key"+i,publicPem]))])assert.equal(registry({...environment(),SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify(raw)},"club"),null);
});
test("retained rotated keys are all public and bounded consistently to twenty",()=>{
 const keys=Object.fromEntries(Array.from({length:20},(_,i)=>["key"+i,publicPem]));
 assert.equal(registry({...environment(),SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify(keys)},"club").registry.keys.length,20);
});
test("offline preflight validates dormant settings without enabling or mutating anything",()=>{
 const env=environment(),before={...env},result=inspect(env,"club");
 assert.equal(result.configurationValid,true);assert.equal(result.releaseApproval,"REQUIRED");assert.equal(result.externalChecks,"NOT_PERFORMED");assert.ok(result.activation.every(flag=>flag.status==="DISABLED"));assert.deepEqual(env,before);
 const output=JSON.stringify(result);for(const secret of [privatePem,env.SCE_CONSENT_LIVE_CODE_SECRET,env.SCE_CONSENT_INVITATION_KEYS,env.RESEND_API_KEY])assert.equal(output.includes(secret),false);
});
test("missing invalid preview and foreign configurations report failure without exposing values",()=>{
 const empty=inspect({},"club");assert.equal(empty.configurationValid,false);assert.ok(empty.requiredVariables.every(item=>item.status==="MISSING"));
 for(const patch of [{SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY:"bad"},{SCE_CONSENT_INVITATION_KEYS:"bad"},{SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS:"0"},{SCE_CONSENT_REMINDER_MAX_COUNT:"101"},{VERCEL_ENV:"preview"},{SCE_CONSENT_INVITATION_SEND_ENABLED:"TRUE"}])assert.equal(inspect({...environment(),...patch},"club").configurationValid,false);
 for(const name of ["SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS","SCE_CONSENT_REMINDER_MAX_COUNT"]){const env=environment();delete env[name];const result=inspect(env,"club");assert.equal(result.configurationValid,false);assert.equal(result.requiredVariables.find(item=>item.name===name).status,"MISSING");}
 assert.equal(inspect(environment(),"foreign").configurationValid,false);assert.throws(()=>inspect(environment(),"sce-consent-test-fake"));
});
test("a valid report still distinguishes enabled delivery from offline configuration validity",()=>{
 const r=inspect({...environment(),SCE_CONSENT_LIVE_ENABLED:"true",SCE_CONSENT_INVITATION_SEND_ENABLED:"true"},"club");
 assert.equal(r.configurationValid,true);assert.equal(r.activation.find(item=>item.name==="SCE_CONSENT_INVITATION_SEND_ENABLED").status,"ENABLED");assert.equal(r.releaseApproval,"REQUIRED");assert.ok(r.remainingChecks.includes("DATABASE_MIGRATIONS"));
});

test("offline release readiness rejects an active key that cannot seal a downloadable receipt",()=>{
 const e=environment(),keyId="a".repeat(81),bad={...e,SCE_CONSENT_LIVE_SIGNING_KEY_ID:keyId,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({[keyId]:publicPem})},before={...bad};
 const result=inspect(bad,"club");
 assert.equal(result.configurationValid,false);assert.equal(result.checks.collectionPolicyAndSigning,false);
 assert.equal(result.checks.invitationEncryptionAndSender,false);assert.equal(result.releaseApproval,"REQUIRED");
 assert.equal(result.checks.publicVerificationRegistry,true); // retained registry publishing stays independent of collection
 assert.deepEqual(bad,before);
});

test("offline readiness cannot approve ambiguous live target or invitation key settings",()=>{
 const e=environment(),target=JSON.stringify(JSON.parse(e.SCE_CONSENT_LIVE_TENANTS).club),key=JSON.stringify(JSON.parse(e.SCE_CONSENT_INVITATION_KEYS).outbox);
 for(const patch of [
  {SCE_CONSENT_LIVE_TENANTS:'{"club":'+target+',"club":'+target+'}'},
  {SCE_CONSENT_INVITATION_KEYS:'{"outbox":"AAAA","outbox":'+key+'}'},
 ]){
  const input={...e,...patch},before={...input},result=inspect(input,"club");
  assert.equal(result.configurationValid,false);
  assert.equal(result.releaseApproval,"REQUIRED");
  assert.equal(result.externalChecks,"NOT_PERFORMED");
  assert.deepEqual(input,before);
 }
});


test("offline readiness rejects hidden trailing DER even when a public PEM parses",()=>{
 const e=environment(),publicDer=publicKey.export({format:"der",type:"spki"}),privateDer=privateKey.export({format:"der",type:"pkcs8"});
 const bad="-----BEGIN PUBLIC KEY-----\n"+Buffer.concat([publicDer,privateDer]).toString("base64").match(/.{1,64}/g).join("\n")+"\n-----END PUBLIC KEY-----\n";
 for(const configured of [{retained:bad},{retained:publicPem,other:bad}]){
  const input={...e,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify(configured)},before={...input},result=inspect(input,"club");
  assert.equal(result.configurationValid,false);assert.equal(result.checks.collectionPolicyAndSigning,false);
  assert.equal(result.releaseApproval,"REQUIRED");assert.equal(result.externalChecks,"NOT_PERFORMED");assert.deepEqual(input,before);
 }
});
