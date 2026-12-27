import {test} from "node:test";import assert from "node:assert/strict";import {generateKeyPairSync,randomBytes} from "node:crypto";import {consentLiveRuntimePolicy as read} from "./live-runtime-policy.ts";
const {privateKey,publicKey}=generateKeyPairSync("ed25519");
function env(){return {SCE_CONSENT_LIVE_ENABLED:"true",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"true",VERCEL_ENV:"production",NODE_ENV:"production",SCE_CONSENT_LIVE_TENANTS:JSON.stringify({club:{origin:"https://club.example",policyVersionId:"policy",policyWordingHash:"a".repeat(64),templateVersionId:"template",templateWordingHash:"b".repeat(64),approvalReference:"VL approval record"}}),SCE_CONSENT_LIVE_CODE_SECRET:randomBytes(32).toString("base64"),SCE_CONSENT_LIVE_SIGNING_KEY_ID:"active",SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY:privateKey.export({format:"pem",type:"pkcs8"}).toString(),SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({active:publicKey.export({format:"pem",type:"spki"}).toString()})};}
test("no settings enable collection by default",()=>assert.equal(read({},"club"),null));
test("explicit production tenant policy and matching keys are accepted",()=>assert.equal(read(env(),"club").tenantId,"club"));
test("foreign tenants synthetic tenants preview tests and disabled delivery fail closed",()=>{const e=env();assert.equal(read(e,"foreign"),null);assert.equal(read(e,"sce-consent-test-club"),null);for(const extra of [{VERCEL_ENV:"preview"},{NODE_ENV:"test"},{SCE_CONSENT_LIVE_ENABLED:"false"},{SCE_CONSENT_LIVE_DELIVERY_ENABLED:"false"}])assert.equal(read({...e,...extra},"club"),null);});
test("missing approval malformed hash noncanonical origin and unknown fields fail closed",()=>{for(const extra of [{approvalReference:""},{policyWordingHash:"bad"},{origin:"http://club.example"},{origin:"https://club.example/path"},{unexpected:true}]){const e=env(),targets=JSON.parse(e.SCE_CONSENT_LIVE_TENANTS);Object.assign(targets.club,extra);e.SCE_CONSENT_LIVE_TENANTS=JSON.stringify(targets);assert.equal(read(e,"club"),null);}});
test("wrong signing key private material in public registry and short secrets are rejected",()=>{const e=env(),other=generateKeyPairSync("ed25519");assert.equal(read({...e,SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY:other.privateKey.export({format:"pem",type:"pkcs8"}).toString()},"club"),null);assert.equal(read({...e,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({active:e.SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY})},"club"),null);assert.equal(read({...e,SCE_CONSENT_LIVE_CODE_SECRET:"AAAA"},"club"),null);});

test("live runtime requires an exact production environment and a canonical tenant identifier",()=>{
 const e=env();
 for(const NODE_ENV of [undefined,"","development","test","Production","preview"]){assert.equal(read({...e,NODE_ENV},"club")===null,true,String(NODE_ENV));}
 for(const tenantId of ["club with spaces","club/other","", "x".repeat(181)]){
  const target=JSON.parse(e.SCE_CONSENT_LIVE_TENANTS).club;
  assert.equal(read({...e,SCE_CONSENT_LIVE_TENANTS:JSON.stringify({[tenantId]:target})},tenantId)===null,true,tenantId);
 }
 assert.ok(read(e,"club"));
});

test("active signing ID must fit the existing signed download contract before collection",()=>{
 const e=env(),pem=publicKey.export({format:"pem",type:"spki"}).toString();
 for(const size of [1,80,81,180]){
  const active="a".repeat(size),result=read({...e,SCE_CONSENT_LIVE_SIGNING_KEY_ID:active,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({[active]:pem})},"club");
  assert.equal(!!result,size<=80,"key length "+size);
 }
});
test("reserved-looking configured public key IDs are exact own keys, never prototypes",()=>{
 const e=env(),pem=publicKey.export({format:"pem",type:"spki"}).toString();
 for(const active of ["__proto__","constructor","toString"]){
  const result=read({...e,SCE_CONSENT_LIVE_SIGNING_KEY_ID:active,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({[active]:pem})},"club");
  assert.ok(result);assert.equal(Object.hasOwn(result.publicKeys,active),true);assert.deepEqual(Object.keys(result.publicKeys),[active]);
 }
});
test("live public key material must be a single bounded public PEM, not a key bundle",()=>{
 const e=env(),pem=publicKey.export({format:"pem",type:"spki"}).toString();
 for(const value of [pem+e.SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY,pem+pem,pem+"unexpected trailing data"]){
  assert.equal(read({...e,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({active:value})},"club")===null,true);
 }
 assert.ok(read({...e,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({active:pem.trimEnd().replace(/\n/g,"\r\n")})},"club"));
});

test("ambiguous live tenant or verification-key JSON never selects the last repeated entry",()=>{
 const e=env(),target=JSON.parse(e.SCE_CONSENT_LIVE_TENANTS).club,pem=JSON.parse(e.SCE_CONSENT_LIVE_VERIFICATION_KEYS).active;
 const entry=JSON.stringify(target),key=JSON.stringify(pem);
 for(const ambiguous of [
  '{"club":'+entry+',"cl\\u0075b":'+entry+'}',
  '{"club":{"approvalReference":"Conflicting reference",'+entry.slice(1)+'}',
  '{"club":{"origin":"https://different.example",'+entry.slice(1)+'}',
 ]){
  assert.equal(read({...e,SCE_CONSENT_LIVE_TENANTS:ambiguous},"club")===null,true);
 }
 const keys='{"active":"unexpected","act\\u0069ve":'+key+'}';
 assert.equal(read({...e,SCE_CONSENT_LIVE_VERIFICATION_KEYS:keys},"club")===null,true);
 // Repeated member names in independent tenant objects and braces in text are not ambiguous.
 const distinct=JSON.stringify({club:{...target,approvalReference:'Text {"origin":"notice"}'},other:target});
 assert.ok(read({...e,SCE_CONSENT_LIVE_TENANTS:distinct},"club"));
});


test("live public key PEM must encode exactly one canonical SPKI, including retained keys",()=>{
 const e=env(),pem=publicKey.export({format:"pem",type:"spki"}).toString(),der=publicKey.export({format:"der",type:"spki"});
 const wrapped=bytes=>"-----BEGIN PUBLIC KEY-----\n"+(bytes.toString("base64").match(/.{1,64}/g)??[]).join("\n")+"\n-----END PUBLIC KEY-----\n";
 const malformed=[
  wrapped(Buffer.concat([der,Buffer.from([0,1,2])])),
  wrapped(Buffer.concat([der,privateKey.export({format:"der",type:"pkcs8"})])),
 ];
 for(const bad of malformed){
  assert.equal(read({...e,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({active:bad})},"club")===null,true,"active key must not contain additional DER");
  assert.equal(read({...e,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({active:pem,retained:bad})},"club")===null,true,"retained key must also be exact");
 }
 const other=generateKeyPairSync("ed25519").publicKey.export({format:"pem",type:"spki"}).toString();
 const valid=read({...e,SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({active:pem.trimEnd().replace(/\n/g,"\r\n"),retained:other})},"club");
 assert.ok(valid);assert.deepEqual(Object.keys(valid.publicKeys),["active","retained"]);
});

test("custom Vercel environments and explicit acceptance cannot activate live consent with copied configuration",()=>{
 const e=env();
 for(const VERCEL_TARGET_ENV of ["acceptance"," Acceptance ","preview","stage","custom"]){
  assert.equal(read({...e,VERCEL_TARGET_ENV},"club"),null,VERCEL_TARGET_ENV);
 }
 assert.equal(read({...e,APP_ENV:"acceptance",VERCEL_TARGET_ENV:"production"},"club"),null);
 assert.ok(read({...e,VERCEL_TARGET_ENV:"production",APP_ENV:"prod"},"club"));
});
