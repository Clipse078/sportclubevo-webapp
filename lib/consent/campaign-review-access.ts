import {createSessionConsentWriteDependencies} from "./session-write-dependencies";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS} from "@/lib/permissions/permissions";

/** Shared, server-internal review gate. No data access until both checks pass. */
export async function canReviewConsentCampaign(tenantId:string){
 if(!await createSessionConsentWriteDependencies(tenantId).authorize("ISSUE_LINK"))return false;
 return (await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenantId)).kind==="granted";
}
