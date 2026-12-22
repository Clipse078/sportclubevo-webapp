import {createPrivateKey,createPublicKey,type KeyObject} from "node:crypto";
import {parseConsentRuntimeJson,parseConsentSigningPublicKey} from "./live-runtime-policy";
export type ConsentSyntheticRuntimePolicy={tenantId:string;origin:string;policyVersionId:string;policyWordingHash:string;codeSecret:Uint8Array;inboxKey:Uint8Array;keyId:string;privateKey:KeyObject;publicKeys:Record<string,KeyObject>};
const id=(value:unknown):value is string=>typeof value==="string"&&/^[A-Za-z0-9_-]{1,180}$/.test(value);
function key(value:string|undefined){if(!value||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error("Missing key");const bytes=Buffer.from(value,"base64");if(bytes.length!==32||bytes.toString("base64")!==value)throw Error("Invalid key");return bytes;}
/** Acceptance only. No setting in this parser can enable real-member collection or real mail. */
export function consentSyntheticRuntimePolicy(env:Record<string,string|undefined>,tenantId:string):ConsentSyntheticRuntimePolicy|null{
 const legacyBranch=env.VERCEL_GIT_COMMIT_REF==="feature/clubcorner-consent";
 // PR #1085: only the explicitly approved fictional QA scope on its exact Preview branch.
 const followupBranch=env.VERCEL_GIT_COMMIT_REF==="feature/consent-audience-preview-continuity";
 if(env.SCE_CONSENT_SYNTHETIC_ENABLED!=="true"||env.VERCEL_ENV!=="preview"||(!legacyBranch&&!followupBranch)||env.NODE_ENV==="test"||!/^sce-consent-test-[a-z0-9-]{1,100}$/.test(tenantId))return null;
 if(followupBranch&&(tenantId!=="sce-consent-test-20261215"||
  ["SCE_CLUBCORNER_LIVE_ENABLED","SCE_CONSENT_LIVE_ENABLED","SCE_CONSENT_LIVE_DELIVERY_ENABLED","SCE_CONSENT_INVITATION_SEND_ENABLED","SCE_CONSENT_REMINDER_SEND_ENABLED"].some(flag=>env[flag]!=="false")))return null;
 try{
  const raw=parseConsentRuntimeJson(env.SCE_CONSENT_SYNTHETIC_TARGET??"");
  const fields=["tenantId","origin","databaseHost","databaseName","policyVersionId","policyWordingHash","keyId"];
  if(!raw||typeof raw!=="object"||Object.keys(raw).length!==fields.length||fields.some(field=>!Object.hasOwn(raw,field))||raw.tenantId!==tenantId||!id(raw.policyVersionId)||!id(raw.keyId)||raw.keyId.length>80||!/^[a-f0-9]{64}$/.test(raw.policyWordingHash))return null;
  if(followupBranch&&raw.databaseName!=="sce_consent_acceptance_20261215")return null;
  const database=new URL(env.SCE_CONSENT_DATABASE_URL??""),origin=new URL(raw.origin);
  if(!["postgres:","postgresql:"].includes(database.protocol)||database.hostname!==raw.databaseHost||!database.hostname.endsWith(".neon.tech")||decodeURIComponent(database.pathname.slice(1))!==raw.databaseName||!/^sce_consent_acceptance_[a-z0-9_]+$/.test(raw.databaseName))return null;
  if(origin.protocol!=="https:"||origin.origin!==raw.origin||origin.username||origin.password)return null;
  const privateKey=createPrivateKey(env.SCE_CONSENT_SIGNING_PRIVATE_KEY??"");if(privateKey.asymmetricKeyType!=="ed25519")return null;
  const keys=parseConsentRuntimeJson(env.SCE_CONSENT_VERIFICATION_KEYS??""),publicKeys:Record<string,KeyObject>=Object.create(null);
  if(!keys||typeof keys!=="object"||Array.isArray(keys)||Object.keys(keys).length>10)return null;
  for(const [keyId,value] of Object.entries(keys)){if(!id(keyId))return null;publicKeys[keyId]=parseConsentSigningPublicKey(value);}
  const active=publicKeys[raw.keyId];if(!Object.hasOwn(publicKeys,raw.keyId)||!active||!active.export({type:"spki",format:"der"}).equals(createPublicKey(privateKey).export({type:"spki",format:"der"})))return null;
  const codeSecret=key(env.SCE_CONSENT_CODE_SECRET),inboxKey=key(env.SCE_CONSENT_SYNTHETIC_INBOX_KEY);if(codeSecret.equals(inboxKey))return null;
  return {tenantId,origin:raw.origin,policyVersionId:raw.policyVersionId,policyWordingHash:raw.policyWordingHash,keyId:raw.keyId,privateKey,publicKeys,codeSecret,inboxKey};
 }catch{return null;}
}
