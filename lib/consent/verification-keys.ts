import {readLiveConsentVerificationRegistry} from "./live-verification-keys";
import type {KeyObject} from "node:crypto";
import {consentSyntheticRuntimePolicy} from "./public-runtime-policy";
import {readConsentReceiptPublicKey,verifyConsentReceipt,type SealedConsentReceipt} from "./receipt-core";
export type ConsentVerificationRegistry={format:"SCE-CONSENT-VERIFICATION-KEYS-1";tenantId:string;keys:Array<{keyId:string;publicKey:string}>};
/** Supply this registry from an independently trusted source, never from the receipt itself. */
export function verifyConsentReceiptWithRegistry(receipt:unknown,input:unknown,expectedTenantId:string):boolean{
 try{
  if(typeof expectedTenantId!=="string"||!expectedTenantId.trim()||!input||typeof input!=="object"||Array.isArray(input))return false;
  const registry=input as ConsentVerificationRegistry;
  if(Object.keys(registry).sort().join(",")!=="format,keys,tenantId"||registry.format!=="SCE-CONSENT-VERIFICATION-KEYS-1"||registry.tenantId!==expectedTenantId||!Array.isArray(registry.keys)||registry.keys.length<1||registry.keys.length>20)return false;
  const seen=new Set<string>();
  let selected:{keyId:string;publicKey:KeyObject}|undefined;
  const receiptKeyId=(receipt as SealedConsentReceipt)?.keyId;
  for(const entry of registry.keys){
   if(!entry||Object.keys(entry).sort().join(",")!=="keyId,publicKey"||typeof entry.keyId!=="string"||!/^[A-Za-z0-9_-]{1,180}$/.test(entry.keyId)||seen.has(entry.keyId)||typeof entry.publicKey!=="string")return false;
   seen.add(entry.keyId);
   // Validate exact public SPKI bytes for every retained key and reuse the selected key.
   const publicKey=readConsentReceiptPublicKey(entry.publicKey);
   if(entry.keyId===receiptKeyId)selected={keyId:entry.keyId,publicKey};
  }
  return !!selected&&verifyConsentReceipt(receipt,selected,expectedTenantId);
 }catch{return false;}
}
/** Public material only; unavailable outside the explicitly configured synthetic preview. */
export function handleSyntheticConsentVerificationKeys(request:Request,tenantId:string,env:Record<string,string|undefined>=process.env):Response{
 const headers={"Cache-Control":"private, no-store","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
 const config=consentSyntheticRuntimePolicy(env,tenantId);
 if(!config||new URL(request.url).origin!==config.origin)return new Response(JSON.stringify({error:"Unavailable"}),{status:404,headers});
 const registry:ConsentVerificationRegistry={format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId,keys:Object.entries(config.publicKeys).map(([keyId,key])=>({keyId,publicKey:key.export({type:"spki",format:"pem"}).toString()}))};
 return new Response(JSON.stringify(registry),{status:200,headers});
}

/** Origin-bound public keys only, including retained verification keys after collection is paused. */
export function handleConsentVerificationKeys(request:Request,tenantId:string,env:Record<string,string|undefined>=process.env):Response{
 const synthetic=handleSyntheticConsentVerificationKeys(request,tenantId,env);
 if(synthetic.status===200)return synthetic;
 const config=readLiveConsentVerificationRegistry(env,tenantId);
 if(!config||new URL(request.url).origin!==config.origin)return synthetic;
 return Response.json(config.registry,{headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
}
