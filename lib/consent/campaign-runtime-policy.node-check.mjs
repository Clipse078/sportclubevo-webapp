import {test} from "node:test";import assert from "node:assert/strict";import {generateKeyPairSync} from "node:crypto";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {consentCampaignRuntimePolicy:read,requireConsentCampaignRecipientScope:recipients}=await import("./campaign-runtime-policy.ts");
const {privateKey,publicKey}=generateKeyPairSync("ed25519"),tenantId="sce-consent-test-20261215",origin="https://acceptance.example",url="postgresql://synthetic:synthetic@ep-isolated.neon.tech/sce_consent_acceptance_test";
function environment(){return {NODE_ENV:"production",VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"feature/clubcorner-consent",SCE_CONSENT_SYNTHETIC_ENABLED:"true",DATABASE_URL:url,SCE_CONSENT_DATABASE_URL:url,SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify({tenantId,origin,databaseHost:"ep-isolated.neon.tech",databaseName:"sce_consent_acceptance_test",policyVersionId:"authority",policyWordingHash:"a".repeat(64),keyId:"synthetic"}),SCE_CONSENT_CAMPAIGN_ACCEPTANCE_TARGET:JSON.stringify({tenantId,templateVersionId:"media",templateWordingHash:"b".repeat(64)}),SCE_CONSENT_CODE_SECRET:Buffer.alloc(32,1).toString("base64"),SCE_CONSENT_SYNTHETIC_INBOX_KEY:Buffer.alloc(32,2).toString("base64"),SCE_CONSENT_SIGNING_PRIVATE_KEY:privateKey.export({type:"pkcs8",format:"pem"}).toString(),SCE_CONSENT_VERIFICATION_KEYS:JSON.stringify({synthetic:publicKey.export({type:"spki",format:"pem"}).toString()}),EMAIL_FROM:"Live <real@example.com>",RESEND_API_KEY:"must-not-be-used"};}
test("the isolated Preview can prepare and approve with a fixed synthetic sender but never send",()=>{
 const value=read(environment(),tenantId);assert.ok(value);assert.equal(value.mode,"SYNTHETIC");assert.equal(value.templateVersionId,"media");assert.equal(value.policyVersionId,"authority");assert.equal(value.origin,origin);assert.equal(value.deliveryEnabled,false);assert.equal(value.reminderDeliveryEnabled,false);assert.equal(value.from,"SportClubEvo Acceptance <no-reply@example.invalid>");
 assert.equal(value.encryptionKey(value.encryptionKeyId).byteLength,32);assert.equal(value.encryptionKey("foreign"),undefined);
});
test("derived outbox keys are stable for retry distinct from inbox keys and scoped to origin",()=>{
 const env=environment(),first=read(env,tenantId),second=read(env,tenantId);
 assert.deepEqual(first.encryptionKey(first.encryptionKeyId),second.encryptionKey(second.encryptionKeyId));assert.notDeepEqual(first.encryptionKey(first.encryptionKeyId),Buffer.alloc(32,2));
 const target=JSON.parse(env.SCE_CONSENT_SYNTHETIC_TARGET);target.origin="https://other.example";const other=read({...env,SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify(target)},tenantId);assert.notDeepEqual(first.encryptionKey(first.encryptionKeyId),other.encryptionKey(other.encryptionKeyId));
});
test("shared main databases wrong endpoints database names schemas and branches fail closed",()=>{
 const env=environment();
 for(const patch of [{DATABASE_URL:url.replace("sce_consent_acceptance_test","neondb")},{DATABASE_URL:url.replace("ep-isolated","ep-other")},{DATABASE_URL:url+"?schema=private"},{DATABASE_URL:url.replace(".tech/",".tech:6543/")},{DATABASE_URL:""},{VERCEL_ENV:"production"},{VERCEL_GIT_COMMIT_REF:"STAGE"},{NODE_ENV:"development"},{SCE_CONSENT_SYNTHETIC_ENABLED:"false"}])assert.equal(read({...env,...patch},tenantId),null);
 assert.equal(read(env,"fc-allschwil"),null);
});
test("malformed stale cross-tenant or extra target fields cannot select a policy",()=>{
 for(const value of ["bad",{},[],{tenantId,templateVersionId:"media",templateWordingHash:"bad"},{tenantId:"other",templateVersionId:"media",templateWordingHash:"b".repeat(64)},{tenantId,templateVersionId:"media",templateWordingHash:"b".repeat(64),deliveryEnabled:true}])assert.equal(read({...environment(),SCE_CONSENT_CAMPAIGN_ACCEPTANCE_TARGET:typeof value==="string"?value:JSON.stringify(value)},tenantId),null);
});
test("no live or reminder enable flag can activate the synthetic campaign path",()=>{
 for(const flag of ["SCE_CONSENT_LIVE_ENABLED","SCE_CONSENT_LIVE_DELIVERY_ENABLED","SCE_CONSENT_INVITATION_SEND_ENABLED","SCE_CONSENT_REMINDER_SEND_ENABLED"])assert.equal(read({...environment(),[flag]:"true"},tenantId),null);
});
test("only syntactically valid reserved invalid-domain recipients are accepted in synthetic campaigns",()=>{
 const value=read(environment(),tenantId);
 recipients(value,["parent@example.invalid","other@synthetic.example.invalid"]);
 for(const emails of [[],["real@example.com"],["invalid"],["fake@example.invalid.evil.com"],Array(26).fill("p@example.invalid")])assert.throws(()=>recipients(value,emails));
});
test("the live path retains its existing explicit delivery controls",()=>{
 const env={NODE_ENV:"production",VERCEL_ENV:"production",SCE_CONSENT_LIVE_ENABLED:"true",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"true",SCE_CONSENT_LIVE_TENANTS:JSON.stringify({club:{origin,policyVersionId:"authority",policyWordingHash:"a".repeat(64),templateVersionId:"media",templateWordingHash:"b".repeat(64),approvalReference:"Synthetic verification"}}),SCE_CONSENT_LIVE_CODE_SECRET:Buffer.alloc(32,3).toString("base64"),SCE_CONSENT_LIVE_SIGNING_KEY_ID:"key",SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY:privateKey.export({type:"pkcs8",format:"pem"}).toString(),SCE_CONSENT_LIVE_VERIFICATION_KEYS:JSON.stringify({key:publicKey.export({type:"spki",format:"pem"}).toString()}),SCE_CONSENT_INVITATION_KEY_ID:"outbox",SCE_CONSENT_INVITATION_KEYS:JSON.stringify({outbox:Buffer.alloc(32,4).toString("base64")}),EMAIL_FROM:"Club <club@example.invalid>"};
 const live=read(env,"club");assert.equal(live.mode,"LIVE");assert.equal(live.deliveryEnabled,false);recipients(live,["member@example.com"]);assert.equal(read({...env,SCE_CONSENT_INVITATION_SEND_ENABLED:"true"},"club").deliveryEnabled,false);assert.equal(read({...env,SCE_CONSENT_INVITATION_SEND_ENABLED:"true",SCE_CONSENT_DISTRIBUTION_RELEASE:"approved"},"club").deliveryEnabled,true);
});

test("implicit and explicit PostgreSQL default ports identify the same isolated endpoint",()=>{
 const env=environment(),explicit=url.replace(".tech/",".tech:5432/");
 assert.equal(read({...env,DATABASE_URL:explicit},tenantId)?.mode,"SYNTHETIC");
 assert.equal(read({...env,SCE_CONSENT_DATABASE_URL:explicit},tenantId)?.mode,"SYNTHETIC");
});

test("PR #1085 isolated Preview cannot send or use another database or a live recipient",()=>{
 const qaDatabase="sce_consent_acceptance_20261215",qaUrl=url.replace("sce_consent_acceptance_test",qaDatabase),base=environment();
 const env={...base,VERCEL_GIT_COMMIT_REF:"feature/consent-audience-preview-continuity",DATABASE_URL:qaUrl,SCE_CONSENT_DATABASE_URL:qaUrl,
  SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify({...JSON.parse(base.SCE_CONSENT_SYNTHETIC_TARGET),databaseName:qaDatabase}),SCE_CLUBCORNER_LIVE_ENABLED:"false",SCE_CONSENT_LIVE_ENABLED:"false",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"false",SCE_CONSENT_INVITATION_SEND_ENABLED:"false",SCE_CONSENT_REMINDER_SEND_ENABLED:"false"};
 const result=read(env,tenantId);assert.ok(result);assert.equal(result.mode,"SYNTHETIC");assert.equal(result.deliveryEnabled,false);assert.equal(result.reminderDeliveryEnabled,false);
 recipients(result,["fixture@example.invalid"]);assert.throws(()=>recipients(result,["member@example.com"]));
 assert.equal(read({...env,DATABASE_URL:url},tenantId),null);
 assert.equal(read({...env,VERCEL_ENV:"production"},tenantId),null);
});
