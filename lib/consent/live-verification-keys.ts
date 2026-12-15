import {createPublicKey} from "node:crypto";
import type {ConsentVerificationRegistry} from "./verification-keys";

/** Public receipt verification must survive a collection/mail pause and needs no private key. */
export function readLiveConsentVerificationRegistry(env:Record<string,string|undefined>,tenantId:string):{origin:string;registry:ConsentVerificationRegistry}|null{
 if(env.VERCEL_ENV!=="production"||env.NODE_ENV!=="production"||!/^[A-Za-z0-9_-]{1,180}$/.test(tenantId)||tenantId.startsWith("sce-consent-test-"))return null;
 try{
  const targets=JSON.parse(env.SCE_CONSENT_LIVE_TENANTS??"");
  if(!targets||typeof targets!=="object"||Array.isArray(targets)||!Object.hasOwn(targets,tenantId))return null;
  const target=targets[tenantId],fields=["origin","policyVersionId","policyWordingHash","templateVersionId","templateWordingHash","approvalReference"];
  if(!target||typeof target!=="object"||Object.keys(target).length!==fields.length||fields.some(field=>typeof target[field]!=="string"||!target[field].trim()||target[field].length>2000))return null;
  if(![target.policyVersionId,target.templateVersionId].every(value=>/^[A-Za-z0-9_-]{1,180}$/.test(value))||![target.policyWordingHash,target.templateWordingHash].every(value=>/^[a-f0-9]{64}$/.test(value)))return null;
  const origin=new URL(target.origin);if(origin.protocol!=="https:"||origin.origin!==target.origin||origin.username||origin.password)return null;
  const raw=JSON.parse(env.SCE_CONSENT_LIVE_VERIFICATION_KEYS??"");
  if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length<1||Object.keys(raw).length>20)return null;
  const keys=[];
  for(const [keyId,value] of Object.entries(raw)){
   if(!/^[A-Za-z0-9_-]{1,180}$/.test(keyId)||typeof value!=="string"||value.length>2000||!value.startsWith("-----BEGIN PUBLIC KEY-----"))return null;
   const key=createPublicKey(value);if(key.asymmetricKeyType!=="ed25519")return null;
   keys.push({keyId,publicKey:key.export({type:"spki",format:"pem"}).toString()});
  }
  return {origin:origin.origin,registry:{format:"SCE-CONSENT-VERIFICATION-KEYS-1",tenantId,keys}};
 }catch{return null;}
}
