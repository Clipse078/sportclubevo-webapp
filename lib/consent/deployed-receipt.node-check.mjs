import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash,generateKeyPairSync} from "node:crypto";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {canonicalReceiptJson}=await import("./receipt-json.ts");
const {verifyConsentReceiptWithRegistry:verify}=await import("./verification-keys.ts");
const receipt=JSON.parse(readFileSync(new URL("./fixtures/deployed-synthetic-receipt-20261216.json",import.meta.url),"utf8"));
const registry=JSON.parse(readFileSync(new URL("./fixtures/synthetic-trusted-public-keys.json",import.meta.url),"utf8"));
const tenantId="sce-consent-test-20261215";
test("the deployed single-choice synthetic receipt verifies against the independently archived public key",()=>{
 assert.equal(receipt.payload.tenantId,tenantId);assert.equal(receipt.payload.verifiedEmail,"alex.consents@example.invalid");
 assert.equal(receipt.payload.subjectName,"Sam Beispiel");assert.equal(receipt.payload.actorName,"Alex Beispiel");
 assert.equal(receipt.payload.template.wording.choiceMode,"CLUB_MEDIA");
 assert.equal(receipt.payload.authority.answer.privacyNoticeAcknowledged,true);
 assert.equal(verify(receipt,registry,tenantId),true);
 const choices=new Map(receipt.payload.choices.map(choice=>[choice.category,choice.decision]));
 assert.equal(choices.size,9);
 for(const category of ["WEBSITE_GROUP_PHOTOS","WEBSITE_INDIVIDUAL_PHOTOS","SOCIAL_GROUP_PHOTOS","SOCIAL_INDIVIDUAL_PHOTOS","VIDEO_PUBLICATION","PRINT_PUBLICATIONS"])assert.equal(choices.get(category),"GRANTED");
 for(const category of ["SPONSOR_ADVERTISING","NAME_PUBLICATION","INTERNAL_PUBLICATIONS"])assert.equal(choices.get(category),"DENIED");
});
test("changed decisions wording privacy acknowledgment and signatures fail independent verification",()=>{
 for(const mutate of [
  value=>{value.payload.choices[0].decision=value.payload.choices[0].decision==="GRANTED"?"DENIED":"GRANTED";},
  value=>{value.payload.template.wording.title+=" changed";},
  value=>{value.payload.authority.answer.privacyNoticeAcknowledged=false;},
  value=>{value.signature=(value.signature[0]==="A"?"B":"A")+value.signature.slice(1);},
  value=>{value.payloadHash="0".repeat(64);},
  value=>{value.keyId="unknown";},
 ]){
  const altered=structuredClone(receipt);mutate(altered);assert.equal(verify(altered,registry,tenantId),false);
 }
});
test("wrong tenant and substituted public key cannot validate the deployed receipt",()=>{
 assert.equal(verify(receipt,registry,"other-tenant"),false);
 const other=structuredClone(registry);other.keys[0].publicKey=generateKeyPairSync("ed25519").publicKey.export({type:"spki",format:"pem"}).toString();
 assert.equal(verify(receipt,other,tenantId),false);
});
test("object member order is immaterial but the sealed purpose order must survive download",()=>{
 const copy=JSON.parse(JSON.stringify(receipt,null,2));
 copy.payload=Object.fromEntries(Object.entries(copy.payload).reverse());
 assert.equal(verify(copy,registry,tenantId),true);
 copy.payload.template.wording.purposes.reverse();
 assert.equal(verify(copy,registry,tenantId),false);
 copy.payloadHash=createHash("sha256").update(canonicalReceiptJson(copy.payload)).digest("hex");
 assert.equal(verify(copy,registry,tenantId),false);
});
