import {assessLiveConsentAuthority} from "./live-authority-assessment";
import {createHash} from "node:crypto";
import {consentLiveRuntimePolicy} from "./live-runtime-policy";
import {consentPublicJourneyDependencies} from "./public-journey-service";
import {handleConsentPublicJourney} from "./public-flow-http";
import {consumeConsentRate} from "./shared-throttle";
import {consentLinkTokenHash} from "./invitation-links";
import {verifyConsentTemplateVersion} from "./template-version";
import {authorityPolicyHash,readAuthorityPolicyWording} from "./authority-policy";
const unavailable=()=>Response.json({ok:false,reason:"unavailable"},{status:503,headers:{"Cache-Control":"private, no-store, max-age=0","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff"}});
/** Production adapter. Configuration and policy approval never imply an individual member's consent. */
export async function handleLiveConsentRoute(request:Request,tenantId:string,env:Record<string,string|undefined>){
 const policy=consentLiveRuntimePolicy(env,tenantId);
 if(!policy||new URL(request.url).origin!==policy.origin)return unavailable();
 try{
  const {prisma:db}=await import("../db/prisma");
  const [template,authority]=await Promise.all([
   db.personConsentTemplateVersion.findFirst({where:{tenantId,id:policy.templateVersionId,wordingHash:policy.templateWordingHash,status:"APPROVED"},select:{wordingJson:true,wordingHash:true,approvedByPersonId:true,approvedAt:true}}),
   db.personConsentAuthorityPolicyVersion.findFirst({where:{tenantId,id:policy.policyVersionId,wordingHash:policy.policyWordingHash,status:"APPROVED"},select:{wordingJson:true}}),
  ]);
  if(!template?.approvedAt||!template.approvedByPersonId||!authority)return unavailable();
  const authorityWording=readAuthorityPolicyWording(authority.wordingJson);
  if(!authorityWording.privacyNotice)return unavailable();
  const checked=verifyConsentTemplateVersion({tenantId,versionId:policy.templateVersionId},{tenantId,versionId:policy.templateVersionId,wording:template.wordingJson,wordingHash:template.wordingHash});
  if(checked.wording.choiceMode!=="CLUB_MEDIA"||authorityPolicyHash(readAuthorityPolicyWording(authority.wordingJson))!==policy.policyWordingHash)return unavailable();
  const now=()=>new Date();
  const mail={db,now,deliveryEnabled:true,activeSecretVersion:"live-v1",secret:(version:string)=>version==="live-v1"?policy.codeSecret:undefined,
   throttle:async(input:{phase:"ISSUE"|"VERIFY"|"SESSION";tenantId:string;tokenHash:string})=>input.tenantId===tenantId&&consumeConsentRate(db,tenantId,policy.codeSecret,input.phase,input.tokenHash,input.phase==="ISSUE"?3:input.phase==="VERIFY"?12:120),
   deliver:async(input:{recipient:string;code:string;expiresAt:Date})=>{
    const {sendMail}=await import("../email/mailer");
    const text="Ihr Bestätigungscode: "+input.code+"\nGültig bis "+input.expiresAt.toISOString()+" (UTC).\nDieser Code bestätigt Ihre E-Mail-Adresse, nicht Ihre Medienfreigabe. Falls Sie keinen Code angefordert haben, ignorieren Sie diese Nachricht.";
    await sendMail({to:input.recipient,subject:"SportClubEvo – Bestätigungscode für Medienfreigabe",text,html:"<p>"+text.replaceAll("\n","<br>")+"</p>",idempotencyKey:"consent-code-"+createHash("sha256").update(JSON.stringify([tenantId,input.recipient,input.code,input.expiresAt.toISOString()])).digest("hex")});
   }};
  const deps=consentPublicJourneyDependencies(request,{enabled:true,tenantId,allowedOrigin:policy.origin,db,mail,policyVersionId:policy.policyVersionId,policyWordingHash:policy.policyWordingHash,
   // Mailbox ownership alone is insufficient. Reuse only an exact prior staff assessment.
   assess:assessLiveConsentAuthority,
   keys:{keyId:policy.keyId,privateKey:policy.privateKey,publicKeys:policy.publicKeys},
   throttle:async(_request,hash)=>({allowed:await consumeConsentRate(db,tenantId,policy.codeSecret,"TENANT","0".repeat(64),1500)&&await consumeConsentRate(db,tenantId,policy.codeSecret,"HTTP",hash,120),retryAfterSeconds:900}),
  });
  // Check the configured template binding for every operation, including email and writes.
  const scopeDeps=deps;
  const originalThrottle=scopeDeps.throttle;
  scopeDeps.throttle=async(r,hash)=>{
   const rate=await originalThrottle(r,hash);if(!rate.allowed)return rate;
   const tokenHash=hash;
   const link=tokenHash&&await db.personConsentInvitationLink.findFirst({where:{tenantId,tokenHash,revokedAt:null,expiresAt:{gt:now()}},select:{templateVersionId:true,wordingHash:true,template:{select:{tenantId:true,status:true,wordingJson:true,wordingHash:true}}}});
   if(!link)return {allowed:false,retryAfterSeconds:900};
   const exact=link.templateVersionId===policy.templateVersionId&&link.wordingHash===policy.templateWordingHash;
   // Retired versions remain available for withdrawal under their exact original wording.
   if(!exact&&link.template.status!=="RETIRED")return {allowed:false,retryAfterSeconds:900};
   verifyConsentTemplateVersion({tenantId,versionId:link.templateVersionId},{tenantId:link.template.tenantId,versionId:link.templateVersionId,wording:link.template.wordingJson,wordingHash:link.wordingHash});
   if(link.template.wordingHash!==link.wordingHash)return {allowed:false,retryAfterSeconds:900};
   return rate;
  };
  return await handleConsentPublicJourney(request,tenantId,scopeDeps);
 }catch{return unavailable();}
}
