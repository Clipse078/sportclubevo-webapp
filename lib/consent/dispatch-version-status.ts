import {verifyConsentTemplateVersion} from "./template-version";

type ApprovedTemplate={id:string;wordingJson:unknown;wordingHash:string};

/**
 * Read-model policy selection mirrors the recipient review's bounded,
 * exact approved CLUB_MEDIA selection; a failure never supplies a version.
 * This status is informational, not authorization to issue or renew.
 */
export function currentDispatchMediaVersion(tenantId:string,templates:readonly ApprovedTemplate[]):string|null{
 if(templates.length>20)return null;
 try{
  const media=templates.filter(t=>verifyConsentTemplateVersion(
   {tenantId,versionId:t.id},{tenantId,versionId:t.id,wording:t.wordingJson,wordingHash:t.wordingHash}
  ).wording.choiceMode==="CLUB_MEDIA");
  return media.length===1?media[0].id:null;
 }catch{return null}
}

export function requiresDispatchVersionReview(currentVersion:string|null,previousVersion:string|null):boolean{
 return currentVersion!==null&&previousVersion!==null&&currentVersion!==previousVersion;
}
