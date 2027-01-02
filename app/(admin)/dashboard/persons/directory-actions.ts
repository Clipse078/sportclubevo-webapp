"use server";
import { getActiveTenant,getActiveTenantId } from "@/lib/tenants/active-tenant";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { membershipDayForTenant } from "@/lib/people/membership-validation";
import { parseDirectoryFilter } from "@/lib/people/directory-window";
import { readPersonDirectoryWindow } from "@/lib/people/directory-window-reader";

/** Re-authorize each independent page/filter request. No browser-provided tenant,
 * user, contact permission, ID list or relationship authority is accepted. */
export async function readPeopleDirectoryPage(input:unknown) {
  try {
    const filter=parseDirectoryFilter(input);
    const tenantId=await getActiveTenantId();
    if(!tenantId)return {ok:false as const};
    const [tenant,access,contact]=await Promise.all([
      getActiveTenant(),
      resolveRequestAnyPermission([PERMISSIONS.PEOPLE_VIEW],tenantId),
      resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenantId),
    ]);
    if(tenant?.id!==tenantId||access.kind!=="granted")return {ok:false as const};
    const page=await readPersonDirectoryWindow(tenantId,membershipDayForTenant(new Date(),tenant.timezone),contact.kind==="granted",filter);
    return {ok:true as const,page};
  }catch{return {ok:false as const};}
}
