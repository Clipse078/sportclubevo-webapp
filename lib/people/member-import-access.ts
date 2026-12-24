import {getActiveTenant} from "@/lib/tenants/active-tenant";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
import {localDay} from "@/lib/finance/finance-season";

export async function importAccess(){
 const tenant=await getActiveTenant();
 if(!tenant)return null;
 const checks=await Promise.all([P.USERS_MANAGE_MEMBERSHIPS,P.PEOPLE_VIEW,P.PEOPLE_MANAGE,P.PEOPLE_CONTACT_VIEW,P.PEOPLE_CONTACT_MANAGE,P.TEAMS_MANAGE].map(p=>resolveRequestAnyPermission([p],tenant.id)));
 const auth=checks[0];
 if(auth.kind!=="granted"||checks.some(x=>x.kind!=="granted")||auth.session.user.isImpersonating||auth.session.user.activeTenantId!==tenant.id)return null;
 return {tenantId:tenant.id,actorUserId:auth.session.user.id,today:localDay(new Date(),tenant.timezone)};
}
