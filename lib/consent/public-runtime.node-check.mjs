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

test("synthetic receipt signing IDs and public key material follow the download contract",async()=>{
 const e=environment(),target=JSON.parse(e.SCE_CONSENT_SYNTHETIC_TARGET),pem=pair.publicKey.export({type:"spki",format:"pem"}).toString();
 const configured=(keyId,value=pem)=>({...e,SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify({...target,keyId}),SCE_CONSENT_VERIFICATION_KEYS:JSON.stringify({[keyId]:value})});
 assert.ok(policy(configured("a".repeat(80)),tenant));
 assert.equal(policy(configured("a".repeat(81)),tenant)===null,true);
 for(const bad of [e.SCE_CONSENT_SIGNING_PRIVATE_KEY,pem+e.SCE_CONSENT_SIGNING_PRIVATE_KEY,pem+pem,pem+"unexpected"]){
  assert.equal(policy(configured("test-key",bad),tenant)===null,true);
 }
 const reserved=policy(configured("__proto__"),tenant);
 assert.ok(reserved);assert.equal(Object.hasOwn(reserved.publicKeys,"__proto__"),true);assert.deepEqual(Object.keys(reserved.publicKeys),["__proto__"]);
 const publication=readKeys(new Request(origin+"/api/public/consent/"+tenant+"/verification-keys"),tenant,configured("__proto__"));
 assert.equal(publication.status,200);assert.deepEqual((await publication.json()).keys,[{keyId:"__proto__",publicKey:pem}]);
 let dbLoads=0;
 const denied=await handle(new Request(origin+"/api/public/consent/"+tenant,{method:"POST",body:"{}"}),tenant,configured("a".repeat(81)),async()=>{dbLoads++;throw Error("must not load database");});
 assert.equal(denied.status,503);assert.equal(dbLoads,0);
});


test("ambiguous synthetic target and verification-key JSON fail closed before database access",async()=>{
 const e=environment(),target=e.SCE_CONSENT_SYNTHETIC_TARGET,pem=JSON.parse(e.SCE_CONSENT_VERIFICATION_KEYS)["test-key"],encoded=JSON.stringify(pem);
 const ambiguous=[
  {SCE_CONSENT_SYNTHETIC_TARGET:'{"orig\\u0069n":"https://different.example",'+target.slice(1)},
  {SCE_CONSENT_SYNTHETIC_TARGET:'{"databaseName":"unexpected",'+target.slice(1)},
  {SCE_CONSENT_VERIFICATION_KEYS:'{"test-key":"invalid","test-k\\u0065y":'+encoded+'}'},
  {SCE_CONSENT_VERIFICATION_KEYS:'{"test-key":'+encoded+',"retained":"invalid","retained":'+encoded+'}'}
 ];
 let loads=0;const load=async()=>{loads++;throw Error("must not open database");};
 for(const patch of ambiguous){
  const configured={...e,...patch};
  assert.equal(policy(configured,tenant)===null,true,"ambiguous configuration must be denied");
  assert.equal((await handle(new Request(origin+"/api/public/consent/"+tenant,{method:"POST",body:"{}"}),tenant,configured,load)).status,503);
  assert.equal(readKeys(new Request(origin+"/api/keys"),tenant,configured).status,404);
 }
 assert.equal(loads,0);
 const retained=generateKeyPairSync("ed25519").publicKey.export({format:"pem",type:"spki"}).toString();
 assert.ok(policy({...e,SCE_CONSENT_VERIFICATION_KEYS:JSON.stringify({"test-key":pem,retained})},tenant));
});

test("synthetic public key PEM must contain only its canonical SPKI",async()=>{
 const e=environment(),pem=pair.publicKey.export({format:"pem",type:"spki"}).toString(),der=pair.publicKey.export({format:"der",type:"spki"});
 const wrapped=bytes=>"-----BEGIN PUBLIC KEY-----\n"+(bytes.toString("base64").match(/.{1,64}/g)??[]).join("\n")+"\n-----END PUBLIC KEY-----\n";
 const bad=wrapped(Buffer.concat([der,pair.privateKey.export({format:"der",type:"pkcs8"})]));
 let loads=0;const load=async()=>{loads++;throw Error("must not open database");};
 for(const keys of [{"test-key":bad},{"test-key":pem,retained:bad}]){
  const configured={...e,SCE_CONSENT_VERIFICATION_KEYS:JSON.stringify(keys)};
  assert.equal(policy(configured,tenant)===null,true);
  assert.equal((await handle(new Request(origin+"/api/public/consent/"+tenant,{method:"POST",body:"{}"}),tenant,configured,load)).status,503);
  assert.equal(readKeys(new Request(origin+"/api/keys"),tenant,configured).status,404);
 }
 assert.equal(loads,0);
 assert.ok(policy({...e,SCE_CONSENT_VERIFICATION_KEYS:JSON.stringify({"test-key":pem.trimEnd().replace(/\n/g,"\r\n")})},tenant));
});

test("PR #1085 Preview permits only the approved isolated database and fictional tenant with all live flags explicitly off",()=>{
 const qaTenant="sce-consent-test-20261215",qaDatabase="sce_consent_acceptance_20261215";
 const base=environment(),target={...JSON.parse(base.SCE_CONSENT_SYNTHETIC_TARGET),tenantId:qaTenant,databaseName:qaDatabase};
 const env={...base,VERCEL_GIT_COMMIT_REF:"feature/consent-audience-preview-continuity",SCE_CONSENT_DATABASE_URL:base.SCE_CONSENT_DATABASE_URL.replace("sce_consent_acceptance_test",qaDatabase),
  SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify(target),SCE_CLUBCORNER_LIVE_ENABLED:"false",SCE_CONSENT_LIVE_ENABLED:"false",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"false",SCE_CONSENT_INVITATION_SEND_ENABLED:"false",SCE_CONSENT_REMINDER_SEND_ENABLED:"false"};
 assert.ok(policy(env,qaTenant));
 for(const branch of ["STAGE","feature/consent-audience-preview-continuity-extra","feature/another-preview"])assert.equal(policy({...env,VERCEL_GIT_COMMIT_REF:branch},qaTenant),null);
 assert.equal(policy({...env,VERCEL_ENV:"production"},qaTenant),null);
 const wrongTenant="sce-consent-test-unapproved";
 assert.equal(policy({...env,SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify({...target,tenantId:wrongTenant})},wrongTenant),null);
 assert.equal(policy({...env,SCE_CONSENT_DATABASE_URL:env.SCE_CONSENT_DATABASE_URL.replace(qaDatabase,"sce_consent_acceptance_other"),SCE_CONSENT_SYNTHETIC_TARGET:JSON.stringify({...target,databaseName:"sce_consent_acceptance_other"})},qaTenant),null);
 for(const flag of ["SCE_CLUBCORNER_LIVE_ENABLED","SCE_CONSENT_LIVE_ENABLED","SCE_CONSENT_LIVE_DELIVERY_ENABLED","SCE_CONSENT_INVITATION_SEND_ENABLED","SCE_CONSENT_REMINDER_SEND_ENABLED"]){
  assert.equal(policy({...env,[flag]:"true"},qaTenant),null);
  assert.equal(policy({...env,[flag]:undefined},qaTenant),null);
 }
});
