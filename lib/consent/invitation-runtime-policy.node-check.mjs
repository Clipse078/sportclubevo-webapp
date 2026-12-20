import {test} from "node:test";import assert from "node:assert/strict";import {generateKeyPairSync,randomBytes} from "node:crypto";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {consentInvitationRuntimePolicy:read}=await import("./invitation-runtime-policy.ts");
const {privateKey,publicKey}=generateKeyPairSync("ed25519");
function env(){return {SCE_CONSENT_LIVE_ENABLED:"true",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"true",VERCEL_ENV:"production",NODE_ENV:"production",SCE_CONSENT_LIVE_TENANTS:JSON.stringify({club:{origin:"https://club.example",policyVersionId:"policy",policyWordingHash:"a".repeat(64),templateVersionId:"template",templateWordingHash:"b".repeat(64),approvalReference:"Synthetic approved policy"}}),SCE_CONSENT_LIVE_CODE_SECRET:randomBytes(32).toString("base64"),SCE_CONSENT_LIVE_SIGNING_KEY_ID:"active",SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY:privateKey.export({format:"pem",type:"pkcs8"}).toString(),SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({active:publicKey.export({format:"pem",type:"spki"}).toString()}),SCE_CONSENT_INVITATION_KEY_ID:"outbox",SCE_CONSENT_INVITATION_KEYS:JSON.stringify({outbox:randomBytes(32).toString("base64")}),EMAIL_FROM:"Club <club@example.invalid>"};}
test("invitation preparation does not enable sending and keys stay server-side",()=>{const p=read(env(),"club");assert.ok(p);assert.equal(p.deliveryEnabled,false);assert.equal(p.encryptionKey("outbox").length,32);assert.equal(p.encryptionKey("foreign"),undefined);assert.equal(read({...env(),SCE_CONSENT_INVITATION_SEND_ENABLED:"true"},"club").deliveryEnabled,true);});
test("invalid keys senders foreign tenants and preview fail closed",()=>{const e=env();assert.equal(read(e,"foreign"),null);for(const patch of [{VERCEL_ENV:"preview"},{SCE_CONSENT_INVITATION_KEY_ID:"missing"},{SCE_CONSENT_INVITATION_KEYS:"{}"},{SCE_CONSENT_INVITATION_KEYS:JSON.stringify({outbox:"AAAA"})},{EMAIL_FROM:"Club\r\nBcc: victim@example.invalid"},{EMAIL_FROM:""}])assert.equal(read({...e,...patch},"club"),null);});

test("duplicate outbox encryption key names are invalid even when the last value is valid",()=>{
 const e=env(),valid=JSON.stringify(JSON.parse(e.SCE_CONSENT_INVITATION_KEYS).outbox);
 for(const duplicate of [
  '{"outbox":"AAAA","outbox":'+valid+'}',
  '{"outbox":'+valid+',"outb\\u006fx":'+valid+'}',
 ]){
  assert.equal(read({...e,SCE_CONSENT_INVITATION_KEYS:duplicate},"club")===null,true);
 }
 const retained=JSON.stringify({outbox:JSON.parse(e.SCE_CONSENT_INVITATION_KEYS).outbox,previous:randomBytes(32).toString("base64")});
 assert.equal(read({...e,SCE_CONSENT_INVITATION_KEYS:retained},"club").encryptionKey("previous").length,32);
});
