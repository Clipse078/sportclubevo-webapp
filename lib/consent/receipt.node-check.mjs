import {test} from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {sealConsentReceipt:seal,verifyConsentReceipt:verify}=await import("./receipt-core.ts");
const {encryptConsentAudit:encrypt,decryptConsentAudit:decrypt,consentAuditHash}=await import("./receipt-audit.ts");
const {createConsentTemplateVersion}=await import("./template-version.ts");
const {authorityPolicyHash}=await import("./authority-policy.ts");
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const pair=generateKeyPairSync("ed25519");
const policy={locale:"de",title:"Synthetic authority",emailNotice:"Synthetic",selfDeclaration:"Synthetic",guardianDeclaration:"Synthetic",intentDeclaration:"Synthetic",reviewNotice:"Synthetic",allowSelfDeclarations:true,allowGuardianDeclarations:true};
const template=createConsentTemplateVersion({tenantId:"a",versionId:"v1"},{locale:"de",title:"Synthetic media",introduction:"Synthetic",controller:"Synthetic",withdrawalInstructions:"Synthetic",privacyNotice:"Synthetic",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Synthetic exact wording"}))});
function payload(){return {version:1,receiptId:"receipt",tenantId:"a",tenantName:"Synthetic Club",subjectPersonId:"member",subjectName:"Synthetic Member",actorPersonId:"parent",actorName:"Synthetic Parent",submittedAt:"2026-12-14T12:00:00.000Z",mailboxVerifiedAt:"2026-12-14T11:55:00.000Z",mailboxChallengeId:"challenge",verifiedEmail:"parent@example.invalid",requestKey:"request",
 template:{versionId:"v1",wordingHash:template.wordingHash,wording:template.wording},authority:{declarationId:"declaration",policyVersionId:"p1",wordingHash:authorityPolicyHash(policy),wording:policy,answer:{signedName:"Synthetic Parent",basis:"GUARDIAN",authorityConfirmed:true,intentConfirmed:true,knownObjection:"NO"}},
 choices:CONSENT_CATEGORIES.map(category=>({category,decision:"DENIED"})),audit:{metadataHash:null,retainUntil:null}};}
test("platform seals bind exact legal snapshots identity UTC times mailbox and independent choices",()=>{
 const receipt=seal(payload(),"test-key",pair.privateKey);
 assert.equal(verify(receipt,{keyId:"test-key",publicKey:pair.publicKey},"a"),true);
 assert.equal(verify(receipt,{keyId:"test-key",publicKey:pair.publicKey},"other"),false);
 const reordered=Object.fromEntries(Object.entries(payload()).reverse());assert.equal(seal(reordered,"test-key",pair.privateKey).signature,receipt.signature);
});
test("altered identity answers timestamps text hashes or signature fail verification",()=>{
 const original=seal(payload(),"test-key",pair.privateKey);
 for(const change of [r=>r.payload.subjectName="Other",r=>r.payload.choices[0].decision="GRANTED",r=>r.payload.submittedAt="2026-12-14T12:01:00.000Z",r=>r.payload.template.wording.privacyNotice="Changed",r=>r.payload.verifiedEmail="other@example.invalid",r=>r.signature="A".repeat(86)]){
  const changed=structuredClone(original);change(changed);assert.equal(verify(changed,{keyId:"test-key",publicKey:pair.publicKey}),false);
 }
});
test("untrusted signing keys unknown receipt fields and non-UTC evidence cannot pass",()=>{
 const receipt=seal(payload(),"test-key",pair.privateKey),other=generateKeyPairSync("ed25519");
 assert.equal(verify(receipt,{keyId:"test-key",publicKey:other.publicKey}),false);
 assert.equal(verify(receipt,{keyId:"other-key",publicKey:pair.publicKey}),false);
 assert.throws(()=>seal({...payload(),dateOfBirth:"private"},"test-key",pair.privateKey));
 assert.throws(()=>seal({...payload(),submittedAt:"2026-12-14T13:00:00+01:00"},"test-key",pair.privateKey));
});
test("IP metadata is encrypted and authenticated to tenant member receipt and retention",()=>{
 const key=Buffer.alloc(32,9),binding={tenantId:"a",subjectPersonId:"member",receiptId:"receipt",retainUntil:"2026-12-15T12:00:00.000Z"};
 const encrypted=encrypt(binding,{ip:"192.0.2.1",source:"TRUSTED_EDGE"},key,"audit-key");
 assert.equal(JSON.stringify(encrypted).includes("192.0.2.1"),false);assert.match(consentAuditHash(encrypted),/^[a-f0-9]{64}$/);
 assert.equal(decrypt(binding,encrypted,key,"audit-key",new Date("2026-12-14T12:00:00Z")).ip,"192.0.2.1");
 assert.throws(()=>decrypt({...binding,tenantId:"other"},encrypted,key,"audit-key",new Date("2026-12-14T12:00:00Z")));
 assert.throws(()=>decrypt(binding,encrypted,key,"audit-key",new Date(binding.retainUntil)));
 assert.throws(()=>encrypt(binding,{ip:"192.0.2.1",source:"UNAVAILABLE"},key,"audit-key"));
});
test("purging private metadata does not alter the independently verifiable receipt",()=>{
 const binding={tenantId:"a",subjectPersonId:"member",receiptId:"receipt",retainUntil:"2026-12-15T12:00:00.000Z"};
 const encrypted=encrypt(binding,{ip:"2001:db8::1",source:"TRUSTED_EDGE"},Buffer.alloc(32,3),"audit-key");
 const receipt=seal({...payload(),audit:{metadataHash:consentAuditHash(encrypted),retainUntil:binding.retainUntil}},"test-key",pair.privateKey);
 assert.equal(verify(receipt,{keyId:"test-key",publicKey:pair.publicKey}),true);
});

const {verifyConsentReceiptWithRegistry:verifyRegistry}=await import("./verification-keys.ts");
test("independent registry rejects tampering wrong tenant duplicate keys and private key material",()=>{
 const receipt=seal(payload(),"test-key",pair.privateKey),registry={format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId:"a",keys:[{keyId:"test-key",publicKey:pair.publicKey.export({type:"spki",format:"pem"})}]};
 assert.equal(verifyRegistry(receipt,registry,"a"),true);assert.equal(verifyRegistry(receipt,registry,"other"),false);
 const changed=structuredClone(receipt);changed.payload.choices[0].decision="GRANTED";assert.equal(verifyRegistry(changed,registry,"a"),false);
 assert.equal(verifyRegistry(receipt,{...registry,keys:[...registry.keys,...registry.keys]},"a"),false);
 assert.equal(verifyRegistry(receipt,{...registry,keys:[{keyId:"test-key",publicKey:pair.privateKey.export({type:"pkcs8",format:"pem"})}]},"a"),false);
 assert.equal(verifyRegistry(receipt,{...registry,keys:[{...registry.keys[0],secret:"unexpected"}]},"a"),false);
});

test("offline command succeeds for trusted receipt and fails for tampered content",async()=>{
 const {mkdtemp,writeFile,unlink,rmdir}=await import("node:fs/promises"),{tmpdir}=await import("node:os"),{join}=await import("node:path"),{spawnSync}=await import("node:child_process");
 const dir=await mkdtemp(join(tmpdir(),"sce-receipt-check-")),receiptPath=join(dir,"receipt.json"),registryPath=join(dir,"keys.json");
 try{
  const receipt=seal(payload(),"test-key",pair.privateKey),registry={format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId:"a",keys:[{keyId:"test-key",publicKey:pair.publicKey.export({type:"spki",format:"pem"})}]};
  await writeFile(receiptPath,JSON.stringify(receipt));await writeFile(registryPath,JSON.stringify(registry));
  const {fileURLToPath}=await import("node:url"); const run=tenant=>spawnSync(process.execPath,[fileURLToPath(new URL("../../scripts/consent/verify-receipt.mjs",import.meta.url)),receiptPath,registryPath,tenant],{encoding:"utf8"});
  const valid=run("a");assert.equal(valid.status,0,valid.stderr);assert.match(valid.stdout,/VALID: platform integrity seal/);
  const encoded=JSON.stringify(receipt,null,2);
  const escaped=encoded.replace('"subjectName"', '"subject\\u004eame"');
  assert.notEqual(escaped,encoded);
  await writeFile(receiptPath,escaped);
  assert.equal(run("a").status,0);
  for(const ambiguous of [
   encoded.replace('"decision":','"decision":"WITHDRAWN","decision":'),
   escaped.replace('"subject\\u004eame":','"subjectName":"Different","subject\\u004eame":'),
  ]){
   assert.deepEqual(JSON.parse(ambiguous),receipt);
   await writeFile(receiptPath,ambiguous);
   assert.equal(run("a").status,1);
  }
  await writeFile(receiptPath,encoded);
  await writeFile(registryPath,JSON.stringify(registry).replace('"publicKey":','"publicKey":"other","publicKey":'));
  assert.equal(run("a").status,1);
  await writeFile(registryPath,JSON.stringify(registry));
  assert.equal(run("other").status,1);receipt.payload.subjectName="Altered";await writeFile(receiptPath,JSON.stringify(receipt));assert.equal(run("a").status,1);
 }finally{await Promise.all([unlink(receiptPath).catch(()=>{}),unlink(registryPath).catch(()=>{})]);await rmdir(dir);}
});

test("an explicitly empty tenant cannot turn exact verification into unscoped verification",()=>{
 const receipt=seal(payload(),"test-key",pair.privateKey),trusted={keyId:"test-key",publicKey:pair.publicKey};
 assert.equal(verify(receipt,trusted),true); // deliberate unscoped server/internal verification remains available
 for(const tenant of ["",null]){
  assert.equal(verify(receipt,trusted,tenant),false);
  const registry={format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId:tenant,keys:[{keyId:"test-key",publicKey:pair.publicKey.export({type:"spki",format:"pem"})}]};
  assert.equal(verifyRegistry(receipt,registry,tenant),false);
 }
});
test("registry rejects appended private key, another public key or trailing junk even when the first key is valid",()=>{
 const receipt=seal(payload(),"test-key",pair.privateKey),publicKey=pair.publicKey.export({type:"spki",format:"pem"}),privateKey=pair.privateKey.export({type:"pkcs8",format:"pem"});
 for(const extra of [privateKey,publicKey,"unexpected trailing text"]){
  const registry={format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId:"a",keys:[{keyId:"test-key",publicKey:publicKey+extra}]};
  assert.equal(verifyRegistry(receipt,registry,"a"),false);
 }
 // Standard exported PEM, including conventional CRLF and no terminal newline, is accepted.
 const registry={format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId:"a",keys:[{keyId:"test-key",publicKey:publicKey.trimEnd().replace(/\n/g,"\r\n")}]};
 assert.equal(verifyRegistry(receipt,registry,"a"),true);
});
test("fresh seals enforce the existing bounded download key ID grammar",()=>{
 for(const invalid of ["bad id","a/b","ä","a".repeat(81),""]){
  assert.throws(()=>seal(payload(),invalid,pair.privateKey),/key|receipt/i);
 }
 for(const valid of ["a","a".repeat(80),"2026_12-key"]){
  const receipt=seal(payload(),valid,pair.privateKey);
  assert.equal(verify(receipt,{keyId:valid,publicKey:pair.publicKey},"a"),true);
 }
});

test("all twenty retained public keys must be valid, including keys unrelated to the sealed receipt",()=>{
 const receipt=seal(payload(),"retained-19",pair.privateKey),publicKey=pair.publicKey.export({type:"spki",format:"pem"});
 const keys=Array.from({length:20},(_,i)=>({keyId:"retained-"+i,publicKey}));
 const registry={format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId:"a",keys};
 assert.equal(verifyRegistry(receipt,registry,"a"),true);
 assert.equal(verifyRegistry(receipt,{...registry,keys:keys.map((key,i)=>i===0?{...key,publicKey:publicKey+"unrelated trailing data"}:key)},"a"),false);
});

test("one public PEM must contain exactly the Ed25519 SPKI bytes, not hidden trailing data",()=>{
 const receipt=seal(payload(),"test-key",pair.privateKey);
 const der=pair.publicKey.export({type:"spki",format:"der"});
 const syntheticPrivate=pair.privateKey.export({type:"pkcs8",format:"der"});
 const toPem=bytes=>"-----BEGIN PUBLIC KEY-----\n"+bytes.toString("base64")+"\n-----END PUBLIC KEY-----\n";
 const publicKey=toPem(der),registry={format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId:"a",keys:[{keyId:"test-key",publicKey}]};
 assert.equal(verifyRegistry(receipt,registry,"a"),true);
 for(const extra of [syntheticPrivate,Buffer.from([0,1,2,3])]){
  const malformed=toPem(Buffer.concat([der,extra]));
  assert.equal(verifyRegistry(receipt,{...registry,keys:[{keyId:"test-key",publicKey:malformed}]},"a"),false);
  assert.equal(verifyRegistry(receipt,{...registry,keys:[{keyId:"other",publicKey:malformed},...registry.keys]},"a"),false);
  assert.equal(verify(receipt,{keyId:"test-key",publicKey:malformed},"a"),false);
 }
});

test("direct verification accepts public keys only, never private PEM or multiple PEM objects",()=>{
 const receipt=seal(payload(),"test-key",pair.privateKey);
 const publicKey=pair.publicKey.export({type:"spki",format:"pem"});
 assert.equal(verify(receipt,{keyId:"test-key",publicKey},"a"),true);
 assert.equal(verify(receipt,{keyId:"test-key",publicKey:pair.privateKey},"a"),false);
 for(const invalid of [pair.privateKey.export({type:"pkcs8",format:"pem"}),publicKey+publicKey,publicKey+"unread trailing data"])
  assert.equal(verify(receipt,{keyId:"test-key",publicKey:invalid},"a"),false);
});

test("fresh seals cannot omit sparse choices or sign an undownloadable choice array",()=>{
 const sparse=Array(2);sparse[1]={category:CONSENT_CATEGORIES[0],decision:"DENIED"};
 for(const choices of [Array(1),sparse])assert.throws(()=>seal({...payload(),choices},"test-key",pair.privateKey));
});

test("receipt evidence and audit retention are ordered by actual UTC instant",()=>{
 const before="9999-12-31T23:59:59.999Z",after="+010000-01-01T00:00:00.000Z";
 assert.throws(()=>seal({...payload(),submittedAt:before,mailboxVerifiedAt:after},"test-key",pair.privateKey));
 assert.throws(()=>seal({...payload(),submittedAt:after,mailboxVerifiedAt:after,audit:{metadataHash:"a".repeat(64),retainUntil:before}},"test-key",pair.privateKey));
 const valid=seal({...payload(),submittedAt:after,mailboxVerifiedAt:before,audit:{metadataHash:"a".repeat(64),retainUntil:"+010000-01-01T00:00:00.001Z"}},"test-key",pair.privateKey);
 assert.equal(verify(valid,{keyId:"test-key",publicKey:pair.publicKey},"a"),true);
});
