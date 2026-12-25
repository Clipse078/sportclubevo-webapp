import "server-only";
import { prisma } from "@/lib/db/prisma";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { audienceSpecFromStructuralSelectors, assertTenantOwnedStructuralSelectors } from "@/lib/communication/club/club-audience-spec";
import { createOrganisationCommunicationContext } from "@/lib/communication/club/club-communication-context";
import { resolveCommunicationRecipients } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import { audienceCount } from "./audience-count";

const keys=[PERMISSIONS.ORG_VIEW,PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW,
  PERMISSIONS.COMMUNICATION_CLUB_VIEW,PERMISSIONS.COMMUNICATION_CLUB_SEND];
export async function previewActor(tenantId:string) {
  const session=await getRequestAuthSession();
  if(!session||session.user.isImpersonating||
     (session.user.effectiveUserId && session.user.effectiveUserId!==session.user.id))return null;
  const userId=session.user.id;
  const permissions=await getRequestEffectivePermissions(userId,tenantId);
  if(!keys.every(k=>permissions.tenant.includes(k)))return null;
  return prisma.user.findFirst({
    where:{id:userId,isActive:true,tenantMemberships:{some:{tenantId,isActive:true,tenant:{status:"ACTIVE"}}},
      AND:keys.map(key=>({userRoles:{some:{tenantId,orgUnitId:null,role:{
        tenantId,scope:"TENANT" as const,isArchived:false,isTemplate:false,
        rolePermissions:{some:{permission:{key}}}
      }}}}))
    },select:{id:true}
  });
}
export type Counts={total:number;viaGuardian:number;units:number}|null;
export async function previewAudience(tenantId:string,actor:string,_previous:Counts,data:FormData):Promise<Counts> {
  "use server";
  if(!tenantId || !actor || await requireActiveTenantId()!==tenantId)return null;
  const account=await previewActor(tenantId);
  if(!account || account.id!==actor)return null;
  const values=data.getAll("units");
  if(values.length>100 || values.some(x=>typeof x!=="string" || /[\u0000-\u001f]/.test(x)))return null;
  const orgUnitIds=Array.from(new Set(values.map(String)));
  if(!orgUnitIds.length || orgUnitIds.length>100 || orgUnitIds.some(id=>!id.trim() || id.length>120))return null;
  const count=await prisma.orgUnit.count({where:{tenantId,id:{in:orgUnitIds},archivedAt:null,status:"ACTIVE"}});
  if(count!==orgUnitIds.length)return null;
  try{
    const selectors={orgUnitIds};
    await assertTenantOwnedStructuralSelectors({tenantId,selectors});
    const totals=audienceCount();
    await resolveCommunicationRecipients({
      tenantId,senderActor:{userId:actor},context:createOrganisationCommunicationContext(tenantId),
      audience:audienceSpecFromStructuralSelectors(selectors),mode:"PREVIEW",category:"CLUB_INFORMATION",channel:"IN_APP"
    },{previewRoutes:totals.add});
    const ids=totals.keys();
    const active:string[]=[];
    for(let offset=0;offset<ids.length;offset+=500){
      const memberships=await prisma.tenantMembership.findMany({where:{tenantId,isActive:true,user:{isActive:true},
        userId:{in:ids.slice(offset,offset+500)}},select:{userId:true}});
      for(const row of memberships)active.push(row.userId);
    }
    return {...totals.summary(active),units:count};
  }catch{return null}
}
