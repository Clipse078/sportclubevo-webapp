import {createPrivateKey,createPublicKey} from "node:crypto";

/** Reject ambiguous configuration even when JSON.parse has kept only the last member. */
export function parseConsentRuntimeJson(source:string){
 const value=JSON.parse(source),objects:Set<string>[]=[];
 for(const [token] of source.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)){
  if(token==="{")objects.push(new Set());
  else if(token==="}")objects.pop();
  else if(token.endsWith(":")){
   const key=JSON.parse(token.slice(0,-1)) as string,keys=objects.at(-1);
   if(!keys||keys.has(key))throw Error("Ambiguous consent configuration");
   keys.add(key);
  }
 }
 return value;
}
/** Require precisely one public Ed25519 SPKI, not a parser-accepted prefix with hidden trailing DER. */
export function parseConsentSigningPublicKey(value:unknown){
 if(typeof value!=="string"||value.length>2000)throw Error("Invalid consent public key");
 const pem=/^-----BEGIN PUBLIC KEY-----\r?\n((?:[A-Za-z0-9+/=]+\r?\n)+)-----END PUBLIC KEY-----(?:\r?\n)?$/.exec(value);
 if(!pem||pem[0]!==value)throw Error("Invalid consent public key");
 const key=createPublicKey(value);
 if(key.type!=="public"||key.asymmetricKeyType!=="ed25519"||key.export({type:"spki",format:"der"}).toString("base64")!==pem[1].replace(/\r?\n/g,""))throw Error("Invalid consent public key");
 return key;
}
/** Named custom environments are never live consent delivery targets,
 * even if a platform flag or copied credentials look production-like. */
export function isConsentLiveEnvironment(env:Record<string,string|undefined>){
 const target=env.VERCEL_TARGET_ENV?.trim().toLowerCase();
 const app=env.APP_ENV?.trim().toLowerCase();
 const data=env.SCE_DATA_ENVIRONMENT?.trim().toUpperCase();
 return env.VERCEL_ENV==="production"&&env.NODE_ENV==="production"&&
  (!target||target==="production")&&(!app||["stage","prod","production"].includes(app))&&
  (!data||["STAGE","PRODUCTION"].includes(data));
}
/** Read the exact approved version pins from the canonical tenant configuration.
 * This validates only the document reference, never delivery permission. */
export function readConsentApprovedVersionPins(env:Record<string,string|undefined>,tenantId:string){
 if(!/^[A-Za-z0-9_-]{1,180}$/.test(tenantId)||tenantId.startsWith("sce-consent-test-"))return null;
 try{
 const targets=parseConsentRuntimeJson(env.SCE_CONSENT_LIVE_TENANTS??"");
 if(!targets||typeof targets!=="object"||Array.isArray(targets)||!Object.hasOwn(targets,tenantId))return null;
 const raw=targets[tenantId],fields=["origin","policyVersionId","policyWordingHash","templateVersionId","templateWordingHash","approvalReference"];
 if(!raw||typeof raw!=="object"||Object.keys(raw).length!==fields.length||fields.some(f=>typeof raw[f]!=="string"||!raw[f].trim()||raw[f].length>2000))return null;
 const origin=new URL(raw.origin);
 if(origin.protocol!=="https:"||origin.origin!==raw.origin||origin.username||origin.password)return null;
 if(![raw.policyWordingHash,raw.templateWordingHash].every(v=>/^[a-f0-9]{64}$/.test(v)))return null;
 if(![raw.policyVersionId,raw.templateVersionId].every(v=>/^[A-Za-z0-9_-]{1,180}$/.test(v)))return null;
 return {tenantId,origin:raw.origin as string,policyVersionId:raw.policyVersionId as string,policyWordingHash:raw.policyWordingHash as string,templateVersionId:raw.templateVersionId as string,templateWordingHash:raw.templateWordingHash as string,approvalReference:raw.approvalReference as string};
 }catch{return null;}
}
export function consentLiveRuntimePolicy(env:Record<string,string|undefined>,tenantId:string){
 if(env.SCE_CONSENT_LIVE_ENABLED!=="true"||env.SCE_CONSENT_LIVE_DELIVERY_ENABLED!=="true"||!isConsentLiveEnvironment(env))return null;
 const pins=readConsentApprovedVersionPins(env,tenantId);
 if(!pins)return null;
 try{
 const encoded=env.SCE_CONSENT_LIVE_CODE_SECRET??"",codeSecret=Buffer.from(encoded,"base64");
 if(codeSecret.length!==32||codeSecret.toString("base64")!==encoded)return null;
 const keyId=env.SCE_CONSENT_LIVE_SIGNING_KEY_ID??"";
 // Active signing IDs must fit the signed receipt/download grammar.
 if(!/^[A-Za-z0-9_-]{1,80}$/.test(keyId))return null;
 const privateKey=createPrivateKey(env.SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY??"");
 if(privateKey.asymmetricKeyType!=="ed25519")return null;
 const configured=parseConsentRuntimeJson(env.SCE_CONSENT_LIVE_VERIFICATION_KEYS??"");
 if(!configured||typeof configured!=="object"||Array.isArray(configured)||Object.keys(configured).length<1||Object.keys(configured).length>20)return null;
 const publicKeys:Record<string,ReturnType<typeof createPublicKey>>=Object.create(null);
 for(const [id,value] of Object.entries(configured)){
  if(!/^[A-Za-z0-9_-]{1,180}$/.test(id))return null;
  publicKeys[id]=parseConsentSigningPublicKey(value);
 }
 const active=publicKeys[keyId];
 if(!Object.hasOwn(publicKeys,keyId)||!active||!active.export({type:"spki",format:"der"}).equals(createPublicKey(privateKey).export({type:"spki",format:"der"})))return null;
 return {...pins,codeSecret,keyId,privateKey,publicKeys};
 }catch{return null;}
}
