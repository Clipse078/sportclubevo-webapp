import {authorityPolicyHash,readAuthorityPolicyWording} from "./authority-policy";
import {verifyConsentTemplateVersion} from "./template-version";

export type ConsentCampaignPolicyScope={tenantId:string;templateVersionId:string;templateWordingHash:string;policyVersionId:string;policyWordingHash:string};
export type ConsentStoredPolicy={id:string;tenantId:string;locale:string;status:string;wordingHash:string;wordingJson:unknown};
/** Redacted, read-only inspection. A pass never authorizes collection or delivery. */
export function inspectConsentCampaignPolicies(scope:ConsentCampaignPolicyScope,rows:{templates:readonly ConsentStoredPolicy[];authorities:readonly ConsentStoredPolicy[]}){
 const validId=(value:unknown)=>typeof value==="string"&&/^[A-Za-z0-9_-]{1,180}$/.test(value);
 if(![scope.tenantId,scope.templateVersionId,scope.policyVersionId].every(validId)||![scope.templateWordingHash,scope.policyWordingHash].every(value=>/^[a-f0-9]{64}$/.test(value)))throw Error("Invalid campaign policy scope");
 const bounded=rows.templates.length<=20&&rows.authorities.length<=1;
 const scoped=bounded&&[...rows.templates,...rows.authorities].every(row=>row.tenantId===scope.tenantId&&row.status==="APPROVED");
 let mediaPolicyValid=false,authorityPolicyValid=false,privacyNoticePresent=false,policySelectionUnique=false;
 if(scoped){
  try{
   const media=rows.templates.filter(row=>{
    const version=verifyConsentTemplateVersion({tenantId:scope.tenantId,versionId:row.id},{tenantId:row.tenantId,versionId:row.id,wording:row.wordingJson,wordingHash:row.wordingHash});
    if(version.wording.locale!==row.locale)throw Error("Policy locale mismatch");
    return version.wording.choiceMode==="CLUB_MEDIA";
   });
   policySelectionUnique=media.length===1;
   mediaPolicyValid=policySelectionUnique&&media[0].id===scope.templateVersionId&&media[0].wordingHash===scope.templateWordingHash;
  }catch{/* Report booleans only; never policy text or database errors. */}
  const authority=rows.authorities[0];
  if(authority?.id===scope.policyVersionId&&authority.wordingHash===scope.policyWordingHash){
   try{
    const wording=readAuthorityPolicyWording(authority.wordingJson);
    authorityPolicyValid=wording.locale===authority.locale&&authorityPolicyHash(wording)===scope.policyWordingHash;
    privacyNoticePresent=authorityPolicyValid&&!!wording.privacyNotice;
   }catch{/* Fail closed. */}
  }
 }
 const checks={bounded,tenantAndApprovalScope:scoped,policySelectionUnique,mediaPolicyValid,authorityPolicyValid,privacyNoticePresent};
 return {format:"SCE-CONSENT-DATABASE-POLICY-CHECK-1",tenantId:scope.tenantId,checks,policiesReady:Object.values(checks).every(Boolean),deliveryCheck:"NOT_PERFORMED",releaseApproval:"REQUIRED"};
}
