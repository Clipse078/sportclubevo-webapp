import {test} from "node:test";import assert from "node:assert/strict";import {generateKeyPairSync,randomBytes} from "node:crypto";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {consentInvitationRuntimePolicy:read}=await import("./invitation-runtime-policy.ts");
const {privateKey,publicKey}=generateKeyPairSync("ed25519");
function env(){return {SCE_CONSENT_LIVE_ENABLED:"true",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"true",VERCEL_ENV:"production",NODE_ENV:"production",SCE_CONSENT_LIVE_TENANTS:JSON.stringify({club:{origin:"https://club.example",policyVersionId:"policy",policyWordingHash:"a".repeat(64),templateVersionId:"template",templateWordingHash:"b".repeat(64),approvalReference:"Synthetic approved policy"}}),SCE_CONSENT_LIVE_CODE_SECRET:randomBytes(32).toString("base64"),SCE_CONSENT_LIVE_SIGNING_KEY_ID:"active",SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY:privateKey.export({format:"pem",type:"pkcs8"}).toString(),SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({active:publicKey.export({format:"pem",type:"spki"}).toString()}),SCE_CONSENT_INVITATION_KEY_ID:"outbox",SCE_CONSENT_INVITATION_KEYS:JSON.stringify({outbox:randomBytes(32).toString("base64")}),EMAIL_FROM:"Club <club@example.invalid>"};}
test("invitation preparation does not enable sending and keys stay server-side",()=>{const p=read(env(),"club");assert.ok(p);assert.equal(p.deliveryEnabled,false);assert.equal(p.encryptionKey("outbox").length,32);assert.equal(p.encryptionKey("foreign"),undefined);assert.equal(read({...env(),SCE_CONSENT_INVITATION_SEND_ENABLED:"true"},"club").deliveryEnabled,false);assert.equal(read({...env(),SCE_CONSENT_INVITATION_SEND_ENABLED:"true",SCE_CONSENT_DISTRIBUTION_RELEASE:"approved"},"club").deliveryEnabled,true);});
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

test("sender readiness rejects malformed or multiple configured addresses without enabling delivery",async()=>{
 const {inspectConsentReleaseConfiguration:inspect}=await import("./release-readiness.ts");
 const disabled={...env(),SCE_CONSENT_LIVE_ENABLED:"false",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"false",SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS:"604800",SCE_CONSENT_REMINDER_MAX_COUNT:"2",RESEND_API_KEY:"synthetic-not-for-network"};
 for(const EMAIL_FROM of ["@","name@","@example.invalid","name@localhost","name@.invalid","name@example..invalid","name@-example.invalid","name..dot@example.invalid","two addresses@example.invalid","sender@example.invalid,other@example.invalid","Club <sender@example.invalid> <other@example.invalid>","Club <sender@example.invalid","Club sender@example.invalid>","sender@example.invalid\n","\r\nsender@example.invalid","Club\u0000 <sender@example.invalid>"]){
  const input={...disabled,EMAIL_FROM},before={...input};
  assert.equal(read({...input,SCE_CONSENT_LIVE_ENABLED:"true",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"true"},"club"),null,JSON.stringify(EMAIL_FROM));
  const report=inspect(input,"club");
  assert.equal(report.configurationValid,false,JSON.stringify(EMAIL_FROM));
  assert.equal(report.checks.invitationEncryptionAndSender,false);
  assert.equal(report.releaseApproval,"REQUIRED");assert.equal(report.externalChecks,"NOT_PERFORMED");
  assert.deepEqual(input,before);
 }
});

test("one conventional sender preserves exact mailbox spelling and display name, without activating delivery",async()=>{
 const {inspectConsentReleaseConfiguration:inspect}=await import("./release-readiness.ts");
 for(const EMAIL_FROM of ["Club+Consent@example.invalid","Club Name <Club+Consent@Example.invalid>","Équipe Sportive <club@example.invalid>",'"Club, Name" <club@example.invalid>',"  Club <club@xn--bcher-kva.example>  "]){
  const e={...env(),EMAIL_FROM,SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS:"604800",SCE_CONSENT_REMINDER_MAX_COUNT:"2",RESEND_API_KEY:"synthetic-not-for-network"};
  const policy=read(e,"club");assert.ok(policy,JSON.stringify(EMAIL_FROM));assert.equal(policy.from,EMAIL_FROM.trim());assert.equal(policy.deliveryEnabled,false);assert.equal(policy.reminderDeliveryEnabled,false);
  const report=inspect(e,"club");assert.equal(report.configurationValid,true);assert.equal(report.externalChecks,"NOT_PERFORMED");assert.equal(report.releaseApproval,"REQUIRED");
 }
});

test("offline configuration does not label a nonempty malformed sender valid",async()=>{
 const {inspectConsentReleaseConfiguration:inspect}=await import("./release-readiness.ts");
 const e={...env(),EMAIL_FROM:"Club <sender@example.invalid>,Other <other@example.invalid>",SCE_CONSENT_LIVE_ENABLED:"false",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"false",SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS:"604800",SCE_CONSENT_REMINDER_MAX_COUNT:"2",RESEND_API_KEY:"synthetic-not-for-network"};
 const result=inspect(e,"club");
 assert.equal(result.requiredVariables.find(item=>item.name==="EMAIL_FROM").status,"PRESENT");
 assert.equal(result.checks.providerCredentialsPresent,true);
 assert.equal(result.checks.invitationEncryptionAndSender,false);
 assert.equal(result.configurationValid,false);
 assert.equal(result.releaseApproval,"REQUIRED");
 assert.ok(result.activation.every(flag=>flag.status==="DISABLED"));
 assert.ok(result.remainingChecks.includes("VERIFIED_MAIL_DOMAIN_AND_PROVIDER_PERMISSIONS"));
});

test("sender mailbox local and DNS label lengths are bounded",()=>{
 const e=env();
 for(const EMAIL_FROM of ["a".repeat(65)+"@example.invalid","a@"+"b".repeat(64)+".invalid","a@"+"b".repeat(63)+"-example.invalid"])assert.equal(read({...e,EMAIL_FROM},"club"),null);
 for(const EMAIL_FROM of ["a".repeat(64)+"@example.invalid","a@"+"b".repeat(63)+".invalid"])assert.equal(read({...e,EMAIL_FROM},"club").from,EMAIL_FROM);
});
