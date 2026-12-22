import {createSessionConsentWriteDependencies} from "./session-write-dependencies";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS} from "@/lib/permissions/permissions";

/** Shared, server-internal review gate. No data access until both checks pass. */
export async function canReviewConsentCampaign(tenantId:string){
 if(!await createSessionConsentWriteDependencies(tenantId).authorize("ISSUE_LINK"))return false;
 return (await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenantId)).kind==="granted";
}

/** The same gates as the routing action; preview never writes. */
export async function canSynchronizeConsentCsvRoutes(tenantId:string){
 if(process.env.VERCEL_ENV!=="production"||process.env.VERCEL_GIT_COMMIT_REF!=="STAGE")return false;
 const deps=createSessionConsentWriteDependencies(tenantId);
 const [actor,authority,editor]=await Promise.all([deps.authorize("ISSUE_LINK"),deps.authorize("VERIFY_AUTHORITY"),resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_MANAGE],tenantId)]);
 return !!actor&&!!authority&&actor.tenantId===tenantId&&authority.tenantId===tenantId&&actor.actorPersonId===authority.actorPersonId&&editor.kind==="granted";
}
