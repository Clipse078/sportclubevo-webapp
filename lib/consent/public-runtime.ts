import type {PrismaClient} from "@prisma/client";
import {consentSyntheticRuntimePolicy} from "./public-runtime-policy";
import {consumeConsentRate} from "./shared-throttle";
import {deliverSyntheticConsentMail} from "./synthetic-inbox";
import {consentPublicJourneyDependencies} from "./public-journey-service";
import {handleConsentPublicJourney} from "./public-flow-http";
export async function handleConfiguredConsentRoute(request:Request,tenantId:string,env:Record<string,string|undefined>=process.env,loadDb?:(url:string)=>Promise<PrismaClient>){
 const policy=consentSyntheticRuntimePolicy(env,tenantId);
 const unavailable=()=>Response.json({ok:false,reason:"unavailable"},{status:503,headers:{"Cache-Control":"private, no-store, max-age=0","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff"}});
 if(!policy){
  if(env.SCE_CONSENT_LIVE_ENABLED!=="true")return unavailable();
  return (await import("./live-runtime")).handleLiveConsentRoute(request,tenantId,env);
 }
 if(new URL(request.url).origin!==policy.origin)return unavailable();
 try{
  const databaseUrl=env.SCE_CONSENT_DATABASE_URL;
  if(!databaseUrl)return unavailable();
  const db=loadDb?await loadDb(databaseUrl):(await import("./synthetic-database")).consentSyntheticDatabase(databaseUrl),now=()=>new Date();
  const mail={db,now,deliveryEnabled:true,activeSecretVersion:"synthetic-v1",secret:(version:string)=>version==="synthetic-v1"?policy.codeSecret:undefined,
   throttle:async(input:{phase:"ISSUE"|"VERIFY"|"SESSION";tenantId:string;tokenHash:string})=>input.tenantId===tenantId&&consumeConsentRate(db,tenantId,policy.codeSecret,input.phase,input.tokenHash,input.phase==="ISSUE"?3:input.phase==="VERIFY"?12:120),
   deliver:async(input:{recipient:string;code:string;expiresAt:Date})=>deliverSyntheticConsentMail(db,tenantId,input,policy.inboxKey)};
  const deps=consentPublicJourneyDependencies(request,{
   enabled:true,tenantId,allowedOrigin:policy.origin,db,mail,policyVersionId:policy.policyVersionId,policyWordingHash:policy.policyWordingHash,
   // This assessment is limited to explicitly isolated synthetic fixtures.
   assess:async()=>({subjectRights:"SATISFIED",expectedResponder:true}),
   keys:{keyId:policy.keyId,privateKey:policy.privateKey,publicKeys:policy.publicKeys},
   throttle:async(_request,hash)=>{
    const global=await consumeConsentRate(db,tenantId,policy.codeSecret,"TENANT","0".repeat(64),1500);
    const allowed=global&&await consumeConsentRate(db,tenantId,policy.codeSecret,"HTTP",hash,120);
    return {allowed,retryAfterSeconds:900};
   },
  });
  const submit=deps.submit;
  deps.submit=async(...args)=>{
   const started=Date.now();
   try{return await submit(...args);}catch(error){
    // Acceptance-only diagnostics: never log messages, SQL, tokens, identities or keys.
    const code=error&&typeof error==="object"&&"code" in error&&typeof error.code==="string"&&/^P[0-9]{4}$/.test(error.code)?error.code:"UNAVAILABLE";
    console.warn("SCE_CONSENT_SYNTHETIC_SAVE_FAILED",{code,elapsedMs:Date.now()-started});
    throw error;
   }
  };
  return await handleConsentPublicJourney(request,tenantId,deps);
 }catch{return unavailable();}
}
