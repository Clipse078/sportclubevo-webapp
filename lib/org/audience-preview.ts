import "server-only";
import { noTenantDenial, tenantRoleGrant } from "../live-tenant-grant";
import { prisma } from "@/lib/db/prisma";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { audienceSpecFromStructuralSelectors, assertTenantOwnedStructuralSelectors } from "@/lib/communication/club/club-audience-spec";
import { createOrganisationCommunicationContext } from "@/lib/communication/club/club-communication-context";
import { resolveCommunicationRecipients } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import { unitLimit } from "./audience-branches";
import { audienceCount } from "./audience-count";
import { activeAudienceUnitWhere } from "@/lib/requirements/requirement-audience-resolvers";
import { seasonAudiencePeople } from "./season-audience-people";

const keys=[PERMISSIONS.ORG_VIEW,PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW,
  PERMISSIONS.COMMUNICATION_CLUB_VIEW,PERMISSIONS.COMMUNICATION_CLUB_SEND];
const rosterKeys=[PERMISSIONS.TEAMS_VIEW,PERMISSIONS.PEOPLE_VIEW];
export async function previewActor(tenantId:string,roster=false) {
  const session=await getRequestAuthSession();
  if(!session||session.user.isImpersonating||
     (session.user.effectiveUserId && session.user.effectiveUserId!==session.user.id))return null;
  const userId=session.user.id;
  const permissions=await getRequestEffectivePermissions(userId,tenantId);
  const required=roster?[...keys,...rosterKeys]:keys;
  if(!required.every(k=>permissions.tenant.includes(k)))return null;
  const user=await prisma.user.findFirst({
    where:{id:userId,isActive:true,tenantMemberships:{some:{tenantId,isActive:true,tenant:{status:"ACTIVE"}}},
      ...noTenantDenial(tenantId,required),
      AND:required.map(key=>({userRoles:{some:tenantRoleGrant(tenantId,key)}}))
    },select:{id:true}
  });
  return user?{id:user.id,canPreviewTeams:rosterKeys.every(k=>permissions.tenant.includes(k))}:null;
}

export type Counts={total:number;viaGuardian:number;units:number;teams?:number}|null;
export async function previewAudience(tenantId:string,actor:string,_previous:Counts,data:FormData):Promise<Counts> {
  "use server";
  return resolvePreview(tenantId,actor,"",data);
}
export async function previewForSeason(tenantId:string,actor:string,season:string,_previous:Counts,data:FormData):Promise<Counts>{
  "use server";
  const option=data.getAll("roster");
  if(typeof season!=="string"||season.length>120||option.length>1||option.length===1&&(option[0]!=="yes"||!season))return null;
  return resolvePreview(tenantId,actor,option.length?season:"",data);
}
async function resolvePreview(tenantId:string,actor:string,season:string,data:FormData):Promise<Counts>{
  if(!tenantId || !actor || await requireActiveTenantId()!==tenantId)return null;
  const account=await previewActor(tenantId,!!season);
  if(!account || account.id!==actor)return null;
  const values=data.getAll("units");
  if(values.length>unitLimit || values.some(x=>typeof x!=="string" || /[\u0000-\u001f]/.test(x)))return null;
  const orgUnitIds=Array.from(new Set(values.map(String)));
  if(!orgUnitIds.length || orgUnitIds.length>unitLimit || orgUnitIds.some(id=>!id.trim() || id.length>120))return null;
  const count=await prisma.orgUnit.count({where:{id:{in:orgUnitIds},...activeAudienceUnitWhere(tenantId)}});
  if(count!==orgUnitIds.length)return null;
  try{
    const selectors={orgUnitIds};
    await assertTenantOwnedStructuralSelectors({tenantId,selectors});
    const audience=audienceSpecFromStructuralSelectors(selectors);
    const roster=season?await seasonAudiencePeople(tenantId,season,orgUnitIds):undefined;
    if(roster===null)return null;
    if(roster)for(let start=0;start<roster.ids.length;start+=500){
      audience.components.push({explicit:{includePersonIds:roster.ids.slice(start,start+500)}});
    }
    const totals=audienceCount();
    await resolveCommunicationRecipients({
      tenantId,senderActor:{userId:actor},context:createOrganisationCommunicationContext(tenantId),
      audience,mode:"PREVIEW",category:"CLUB_INFORMATION",channel:"IN_APP"
    },{previewRoutes:totals.add});
    const ids=totals.keys();
    const active:string[]=[];
    for(let offset=0;offset<ids.length;offset+=500){
      const memberships=await prisma.tenantMembership.findMany({where:{tenantId,isActive:true,user:{isActive:true},
        userId:{in:ids.slice(offset,offset+500)}},select:{userId:true}});
      for(const row of memberships)active.push(row.userId);
    }
    // A large recipient resolution can outlive an administrator's grants.
    if((await previewActor(tenantId,!!season))?.id!==actor || await requireActiveTenantId()!==tenantId)return null;
    return {...totals.summary(active),units:count,...(roster?{teams:roster.count}:{})};
  }catch{return null}
}
