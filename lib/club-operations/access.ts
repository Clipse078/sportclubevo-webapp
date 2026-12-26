import "server-only";
import { noTenantDenial, tenantRoleGrant } from "../live-tenant-grant";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { userHasVereinsleitungWorkspaceAccess } from "@/lib/permissions/vereinsleitung-workspace-access";
import { VEREINSLEITUNG_DEMO_PERMISSIONS } from "@/lib/nav/vereinsleitung-access";
import { PERMISSIONS } from "@/lib/permissions/permissions";

export function activeAdmin(tenantId: string) {
  return {
    isActive: true,
    tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" as const } } },
    ...noTenantDenial(tenantId,[PERMISSIONS.USERS_MANAGE_MEMBERSHIPS]),
    userRoles:{some:tenantRoleGrant(tenantId,PERMISSIONS.USERS_MANAGE_MEMBERSHIPS)}
  };
}
export async function operator() {
  const t = await requireActiveTenantId();
  const {user} = await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS,t);
  if(user.isImpersonating || (user.effectiveUserId && user.effectiveUserId!==user.id)) notFound();
  if(!await prisma.user.findFirst({where:{id:user.id,...activeAdmin(t)},select:{id:true}})) notFound();
  return {t,user:user.id};
}

// Both existing Material layout gates apply to every stock mutation, including
// an issue via Forms. Ordinary requests and consent checks stay independent.
export async function inventoryContext(scope:"material"|"forms"="material") {
  const {t,user} = await operator();
  const inventory=await userHasVereinsleitungWorkspaceAccess(user,t) &&
    (await resolveRequestAnyPermission(VEREINSLEITUNG_DEMO_PERMISSIONS,t)).kind==="granted";
  if(!inventory && scope==="material")notFound();
  async function permitted(key: typeof PERMISSIONS.PEOPLE_VIEW | typeof PERMISSIONS.TEAMS_VIEW) {
    if((await resolveRequestAnyPermission([key],t)).kind!=="granted") return false;
    return Boolean(await prisma.userRole.findFirst({where:{
      ...tenantRoleGrant(t,key),userId:user,user:{...noTenantDenial(t,[key])}
    },select:{id:true}}));
  }
  const [people,teams,club] = await Promise.all([permitted(PERMISSIONS.PEOPLE_VIEW),inventory && permitted(PERMISSIONS.TEAMS_VIEW),
    prisma.tenant.findUnique({where:{id:t},select:{timezone:true}})]);
  let zone=club?.timezone||"UTC";
  const now=new Date();
  let today=now.toISOString().slice(0,10);
  try { today=new Intl.DateTimeFormat("sv-SE",{timeZone:zone}).format(now); }
  catch { zone="UTC"; }
  return {t,user,people,teams,today,zone};
}

// Use the same club day as the due-date checks. Keep the zone on audit entries
// so that repeated local times at the end of daylight saving remain distinct.
export function operationTime(zone:string) {
  return new Intl.DateTimeFormat("de-CH",{
    timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",second:"2-digit",timeZoneName:"short"
  });
}
