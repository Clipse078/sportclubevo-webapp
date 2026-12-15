import {test} from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {consentSyntheticRuntimePolicy:policy}=await import("./public-runtime-policy.ts");
const {handleConfiguredConsentRoute:handle}=await import("./public-runtime.ts");
const {sealSyntheticConsentMail:seal,openSyntheticConsentMail:open}=await import("./synthetic-inbox.ts");
const {consumeConsentRate}=await import("./shared-throttle.ts");
const pair=generateKeyPairSync("ed25519"),tenant="sce-consent-test-runtime",origin="https://acceptance.example";
function environment(){return {NODE_ENV:"production",VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"feature/clubcorner-consent",SCE_CONSENT_SYNTHETIC_ENABLED:"true",SCE_CONSENT_DATABASE_URL:"postgresql://test:test@ep-isolated.neon.tech/sce_consent_acceptance_test",SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify({tenantId:tenant,origin,databaseHost:"ep-isolated.neon.tech",databaseName:"sce_consent_acceptance_test",policyVersionId:"policy",policyWordingHash:"a".repeat(64),keyId:"test-key"}),SCE_CONSENT_CODE_SECRET:Buffer.alloc(32,1).toString("base64"),SCE_CONSENT_SYNTHETIC_INBOX_KEY:Buffer.alloc(32,2).toString("base64"),SCE_CONSENT_SIGNING_PRIVATE_KEY:pair.privateKey.export({type:"pkcs8",format:"pem"}),SCE_CONSENT_VERIFICATION_KEYS:JSON.stringify({"test-key":pair.publicKey.export({type:"spki",format:"pem"})})};}
test("runtime requires isolated synthetic tenant branch database and matching stable keys",()=>{
 const env=environment();assert.ok(policy(env,tenant));
 for(const patch of [{VERCEL_ENV:"production"},{SCE_CONSENT_SYNTHETIC_ENABLED:"false"},{VERCEL_GIT_COMMIT_REF:"STAGE"},{SCE_CONSENT_DATABASE_URL:"postgresql://test:test@ep-isolated.neon.tech/production"},{NODE_ENV:"test"},{SCE_CONSENT_CODE_SECRET:"short"},{SCE_CONSENT_VERIFICATION_KEYS:"{}"}])assert.equal(policy({...env,...patch},tenant),null);
 assert.equal(policy(env,"real-member-tenant"),null);
 const applicationOnly={...env,DATABASE_URL:env.SCE_CONSENT_DATABASE_URL};delete applicationOnly.SCE_CONSENT_DATABASE_URL;assert.equal(policy(applicationOnly,tenant),null);
 const target=JSON.parse(env.SCE_CONSENT_SYNTHETIC_TARGET);assert.equal(policy({...env,SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify({...target,live:true})},tenant),null);
});
test("disabled and wrong-origin routes cannot open a DB or deliver mail",async()=>{
 let loads=0;const db=async()=>{loads++;throw Error("must not load");};
 for(const [env,url] of [[{},origin],[environment(),"https://other.example"]]){
  const result=await handle(new Request(url+"/api/public/consent/"+tenant,{method:"POST",body:"{}"}),tenant,env,db);
  assert.equal(result.status,503);assert.match(result.headers.get("cache-control"),/no-store/);assert.equal(loads,0);
 }
});
test("synthetic inbox encrypts codes, rejects real recipients, checks expiry and authenticates scope",()=>{
 const key=Buffer.alloc(32,7),expiresAt=new Date("2099-01-01T00:00:00Z"),row=seal(tenant,{recipient:"alex@example.invalid",code:"123456",expiresAt},key);
 assert.equal(JSON.stringify(row).includes("123456"),false);assert.equal(open(row,key,new Date()).code,"123456");
 assert.throws(()=>seal(tenant,{recipient:"real@example.com",code:"123456",expiresAt},key));
 assert.throws(()=>seal("real-tenant",{recipient:"alex@example.invalid",code:"123456",expiresAt},key));
 assert.throws(()=>open(row,key,expiresAt));assert.throws(()=>open({...row,tenantId:tenant+"-other"},key,new Date()));
});
test("shared throttling uses an atomic bounded DB increment and fails closed",async()=>{
 let statement,params;
 const db={$queryRaw:async(sql,...values)=>{statement=sql.join("?");params=values;return [{count:1}];}};
 assert.equal(await consumeConsentRate(db,tenant,Buffer.alloc(32,1),"ISSUE","a".repeat(64),3),true);
 assert.match(statement,/ON CONFLICT/);assert.match(statement,/WHERE.*count.*</s);assert.equal(params.includes("a".repeat(64)),false);
 assert.equal(await consumeConsentRate({$queryRaw:async()=>[]},tenant,Buffer.alloc(32,1),"ISSUE","a".repeat(64),3),false);
 await assert.rejects(consumeConsentRate({$queryRaw:async()=>{throw Error("DB unavailable");}},tenant,Buffer.alloc(32,1),"ISSUE","a".repeat(64),3));
});

const {handleSyntheticConsentVerificationKeys:readKeys,verifyConsentReceiptWithRegistry:verifyRegistry}=await import("./verification-keys.ts");
test("public registry exposes only configured public keys on the bound preview origin",async()=>{
 const env=environment(),response=readKeys(new Request(origin+"/api/public/consent/"+tenant+"/verification-keys"),tenant,env);
 assert.equal(response.status,200);assert.match(response.headers.get("cache-control"),/no-store/);
 const registry=await response.json();assert.equal(registry.tenantId,tenant);assert.equal(registry.keys.length,1);
 assert.deepEqual(Object.keys(registry).sort(),["format","keys","tenantId"]);assert.deepEqual(Object.keys(registry.keys[0]).sort(),["keyId","publicKey"]);
 assert.equal(registry.keys[0].publicKey,pair.publicKey.export({type:"spki",format:"pem"}));
 const body=JSON.stringify(registry);for(const secret of [env.SCE_CONSENT_SIGNING_PRIVATE_KEY,env.SCE_CONSENT_CODE_SECRET,env.SCE_CONSENT_SYNTHETIC_INBOX_KEY,env.SCE_CONSENT_DATABASE_URL])assert.equal(body.includes(secret),false);
 for(const [url,target,e] of [[origin,tenant,{}],[origin,tenant,{...env,VERCEL_ENV:"production"}],["https://other.example",tenant,env],[origin,"real-tenant",env]])assert.equal(readKeys(new Request(url),target,e).status,404);
 assert.equal(verifyRegistry({},registry,tenant),false);
});
