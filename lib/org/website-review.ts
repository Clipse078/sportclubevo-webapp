import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS,type PermissionKey } from "@/lib/permissions/permissions";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import type { PublicBranch, Selection } from "./website-projection";

const requiredKeys=[PERMISSIONS.ORG_MANAGE,PERMISSIONS.TEAMS_VIEW,PERMISSIONS.WEBSITE_MANAGE];
export async function reviewAccess(tenantId:string,modifyTeams=false) {
  const needed=modifyTeams?[...requiredKeys,PERMISSIONS.TEAMS_MANAGE]:requiredKeys;
  return authorisedActor(tenantId,needed);
}
export async function staffAccess(tenantId:string) {
  return authorisedActor(tenantId,[PERMISSIONS.ORG_MANAGE,PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.PEOPLE_MANAGE]);
}
async function authorisedActor(tenantId:string,needed:PermissionKey[]) {
  const session=await getRequestAuthSession();
  if(!session || session.user.isImpersonating ||
    (session.user.effectiveUserId && session.user.effectiveUserId!==session.user.id))return false;
  const actor=session.user.id;
  const {tenant}=await getRequestEffectivePermissions(actor,tenantId);
  if(!needed.every(key=>tenant.includes(key)))return false;
  const account=await prisma.user.findFirst({where:{id:actor,isActive:true,
    tenantMemberships:{some:{tenantId,isActive:true,tenant:{status:"ACTIVE"}}},
    AND:needed.map(key=>({userRoles:{some:{tenantId,orgUnitId:null,role:{
      tenantId,scope:"TENANT" as const,isArchived:false,isTemplate:false,rolePermissions:{some:{permission:{key}}}
    }}}}))
  },select:{id:true}});
  return account?.id??false;
}

export async function reviewContext() {
  const tenant=await requireActiveTenantId();
  const actor=await reviewAccess(tenant);
  if(!actor)notFound();
  return {tenant,actor};
}

type Review={revision:number;actor:string;approved:boolean;selection:Selection;snapshot:PublicBranch[];changed:Date};
export async function source(tenant:string,seasonId:string) {
  const [units,records,[last]]=await Promise.all([
    prisma.orgUnit.findMany({where:{tenantId:tenant,status:"ACTIVE",archivedAt:null},
      select:{id:true,name:true,parentId:true},orderBy:[{sortOrder:"asc"},{name:"asc"},{id:"asc"}]}),
    prisma.teamSeason.findMany({where:{seasonId,status:"ACTIVE",team:{tenantId:tenant,isActive:true}},
      select:{id:true,displayName:true,websiteVisible:true,team:{select:{websiteVisible:true}},orgUnits:{
        where:{tenantId:tenant,orgUnit:{tenantId:tenant}},
        select:{orgUnitId:true,isPrimary:true,displayOrder:true}
      }},orderBy:[{displayName:"asc"},{id:"asc"}]}),
    prisma.$queryRaw<Review[]>`SELECT revision,actor,approved,selection,snapshot,changed FROM "OrgWebsiteReview"
      WHERE tenant=${tenant} AND season=${seasonId} ORDER BY revision DESC LIMIT 1`
  ]);
  // Both the parent team and this season must opt in. Never send the
  // parent object to a client or reuse an earlier approval after opt-out.
  const teams=records.map(({team,...row})=>({
    ...row,websiteVisible:row.websiteVisible===true && team.websiteVisible===true
  }));
  return {units,teams,last};
}
