import {createSessionConsentWriteDependencies} from "./session-write-dependencies";
import {consentCampaignReadKeys,consentCsvRoutingKeys} from "./access-policy";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import type {PermissionKey} from "@/lib/permissions/permissions";

export function campaignConsentDependencies(tenantId:string,extra:readonly PermissionKey[]=[]){
 return createSessionConsentWriteDependencies(tenantId,[...consentCampaignReadKeys,...extra]);
}
/** Shared, server-internal review gate. No domain data until the composed rights pass. */
export async function canReviewConsentCampaign(tenantId:string){
 return !!await campaignConsentDependencies(tenantId).authorize("ISSUE_LINK");
}

/** The same gates as the routing action; preview never writes. */
export async function canSynchronizeConsentCsvRoutes(tenantId:string){
 if(process.env.VERCEL_ENV!=="production"||process.env.VERCEL_GIT_COMMIT_REF!=="STAGE")return false;
 return !!await createSessionConsentWriteDependencies(tenantId,consentCsvRoutingKeys.filter(key=>key!==PERMISSIONS.CONSENT_LINK_ISSUE)).authorize("ISSUE_LINK");
}
