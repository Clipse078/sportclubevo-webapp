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

type Review={revision:number;actor:string;approved:boolean;selection:Selection & {sourceVersion?:string};snapshot:PublicBranch[];changed:Date};
export async function source(tenant:string,seasonId:string) {
  const [unitRows,records,[last]]=await Promise.all([
    prisma.orgUnit.findMany({where:{tenantId:tenant,status:"ACTIVE",archivedAt:null},
      select:{id:true,name:true,parentId:true,updatedAt:true},orderBy:[{sortOrder:"asc"},{name:"asc"},{id:"asc"}]}),
    prisma.teamSeason.findMany({where:{seasonId,status:"ACTIVE",team:{tenantId:tenant,isActive:true}},
      select:{id:true,displayName:true,updatedAt:true,websiteVisible:true,team:{select:{websiteVisible:true,updatedAt:true}},orgUnits:{
        where:{tenantId:tenant,orgUnit:{tenantId:tenant}},
        select:{orgUnitId:true,isPrimary:true,displayOrder:true,updatedAt:true}
      }},orderBy:[{displayName:"asc"},{id:"asc"}]}),
    prisma.$queryRaw<Review[]>`SELECT revision,actor,approved,selection,snapshot,changed FROM "OrgWebsiteReview"
      WHERE tenant=${tenant} AND season=${seasonId} ORDER BY revision DESC LIMIT 1`
  ]);
  // Both the parent team and this season must opt in. Never send the
  // parent object to a client or reuse an earlier approval after opt-out.
  const units=unitRows.map(({id,name,parentId})=>({id,name,parentId}));
  const teams=records.map(({id,displayName,team,websiteVisible,orgUnits})=>({
    id,displayName,websiteVisible:websiteVisible===true && team.websiteVisible===true,
    orgUnits:orgUnits.map(({orgUnitId,isPrimary,displayOrder})=>({orgUnitId,isPrimary,displayOrder}))
  }));

  // Bind the review to the selected records, including visibility changes
  // reverted between reads. Never forward these stamps to the public tree.
  const unitDates=new Map(unitRows.map(u=>[u.id,u.updatedAt] as const));
  const teamDates=new Map(records.map(t=>[t.id,t] as const));
  function version(selection:Selection) {
    const stamps:unknown[]=[];
    for(const id of selection.units){
      const date=unitDates.get(id);
      if(!date)return null;
      stamps.push([id,date]);
    }
    for(const id of selection.teams){
      const row=teamDates.get(id);
      const links=row?.orgUnits.filter(link=>link.isPrimary);
      if(!row?.updatedAt||!row.team.updatedAt||!links||links.length!==1||!links[0].updatedAt)return null;
      stamps.push([id,row.updatedAt,row.team.updatedAt,links[0].orgUnitId,links[0].updatedAt]);
    }
    return JSON.stringify(stamps);
  }
  const fresh=Boolean(last?.selection?.sourceVersion&&version(last.selection)===last.selection.sourceVersion);
  return {units,teams,last,version,fresh};
}
