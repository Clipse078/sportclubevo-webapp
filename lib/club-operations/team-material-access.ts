import "server-only";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { userHasVereinsleitungWorkspaceAccess } from "@/lib/permissions/vereinsleitung-workspace-access";
import { VEREINSLEITUNG_DEMO_PERMISSIONS } from "@/lib/nav/vereinsleitung-access";
import { currentOperationAuthority } from "./mutation-authority";

/** Navigation check only. Direct cockpit route independently rechecks the
 * exact team and inventory context. NO access is created by rendering a tab. */
export async function canViewTeamMaterial(tenantId:string,viewerId:string) {
  const access=await resolveRequestAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS,tenantId);
  if(access.kind!=="granted")return false;
  const user=access.session.user;
  if(user.id!==viewerId||user.isImpersonating||(user.effectiveUserId&&user.effectiveUserId!==user.id)||(user.actorUserId&&user.actorUserId!==user.id))return false;
  const team=await resolveRequestAnyPermission([PERMISSIONS.TEAMS_VIEW],tenantId);
  if(team.kind!=="granted")return false;
  if(!await userHasVereinsleitungWorkspaceAccess(viewerId,tenantId)||(await resolveRequestAnyPermission(VEREINSLEITUNG_DEMO_PERMISSIONS,tenantId)).kind!=="granted")return false;
  return currentOperationAuthority(prisma,tenantId,viewerId,{material:true,teams:true});
}
