import "server-only";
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
    userRoles: { some: {
      tenantId, orgUnitId: null, role: {
        tenantId, scope: "TENANT" as const, isArchived: false, isTemplate: false,
        rolePermissions: { some: { permission: { key: PERMISSIONS.USERS_MANAGE_MEMBERSHIPS } } }
      }
    } }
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
      userId:user,tenantId:t,orgUnitId:null,role:{tenantId:t,scope:"TENANT",isArchived:false,isTemplate:false,
        rolePermissions:{some:{permission:{key}}}}
    },select:{id:true}}));
  }
  const [people,teams,club] = await Promise.all([permitted(PERMISSIONS.PEOPLE_VIEW),inventory && permitted(PERMISSIONS.TEAMS_VIEW),
    prisma.tenant.findUnique({where:{id:t},select:{timezone:true}})]);
  let today = new Date().toISOString().slice(0,10);
  try { today = new Intl.DateTimeFormat("sv-SE",{timeZone:club?.timezone||"UTC"}).format(new Date()); } catch { /* UTC */ }
  return {t,user,people,teams,today};
}
