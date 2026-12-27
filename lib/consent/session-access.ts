import {PERMISSIONS,type PermissionKey} from "../permissions/permissions";
import type {ConsentWriteAccess,ConsentWriteOperation} from "./write-service";
type PermissionResult=
 | {kind:"unauthenticated"|"forbidden"}
 | {kind:"granted";session:{user:{id:string;effectiveUserId?:string|null;isImpersonating?:boolean}}};
export type ConsentSessionAccessDependencies={
 activeTenantId:()=>Promise<string|null>;
 resolvePermission:(keys:PermissionKey[],tenantId:string)=>Promise<PermissionResult>;
 /** Must confirm live active membership/user/tenant and the linked active Person. */
 loadActor:(userId:string,tenantId:string)=>Promise<string|null>;
};
const operationPermission:Record<ConsentWriteOperation,PermissionKey>={
 ISSUE_LINK:PERMISSIONS.CONSENT_LINK_ISSUE,
 VERIFY_AUTHORITY:PERMISSIONS.CONSENT_EVIDENCE_VERIFY,
 APPROVE_AUTHORITY_POLICY:PERMISSIONS.CONSENT_TEMPLATE_APPROVE,
 APPROVE_TEMPLATE:PERMISSIONS.CONSENT_TEMPLATE_APPROVE,
 RECORD_DECISION:PERMISSIONS.CONSENT_DECISION_RECORD,
};
export function consentOperationPermission(operation:ConsentWriteOperation):PermissionKey|null{
 return Object.hasOwn(operationPermission,operation)?operationPermission[operation]:null;
}
/** Internal signed-in workflow only. Public links require a separate verified capability. */
export async function authorizeConsentSessionWrite(operation:ConsentWriteOperation,expectedTenantId:string,deps:ConsentSessionAccessDependencies):Promise<ConsentWriteAccess|null>{
 if(!Object.hasOwn(operationPermission,operation))return null;
 const active=await deps.activeTenantId();
 if(!active||active!==expectedTenantId)return null;
 const access=await deps.resolvePermission([operationPermission[operation]],active);
 if(access.kind!=="granted")return null;
 const user=access.session.user;
 // Consent must never be attributed to an impersonated identity.
 if(!user.id||user.isImpersonating||(user.effectiveUserId&&user.effectiveUserId!==user.id))return null;
 const actorPersonId=await deps.loadActor(user.id,active);
 if(!actorPersonId)return null;
 return {tenantId:active,actorPersonId};
}
