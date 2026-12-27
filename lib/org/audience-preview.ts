import "server-only";
import { noTenantDenial, tenantRoleGrant } from "../live-tenant-grant";
import { prisma } from "@/lib/db/prisma";
import { getActiveTenantId, requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { workflowRolePrerequisites, rosterAudienceExtraKeys } from "@/lib/permissions/workflow-role-prerequisites";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { audienceSpecFromStructuralSelectors, assertTenantOwnedStructuralSelectors } from "@/lib/communication/club/club-audience-spec";
import { createOrganisationCommunicationContext } from "@/lib/communication/club/club-communication-context";
import { resolveCommunicationRecipients } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import { unitLimit } from "./audience-branches";
import { audienceCount } from "./audience-count";
import { activeAudienceUnitWhere } from "@/lib/requirements/requirement-audience-resolvers";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import {
  confirmTeamAudiencePlacement,
  readTeamAudiencePeople,
  seasonAudiencePeople,
  type TeamAudienceScope,
} from "./season-audience-people";

const keys=workflowRolePrerequisites.audience.keys;
const rosterKeys=rosterAudienceExtraKeys;
export async function previewActor(tenantId:string,roster=false,extra: readonly PermissionKey[] = []) {
  const session=await getRequestAuthSession();
  if(!session||session.user.isImpersonating||
     (session.user.effectiveUserId && session.user.effectiveUserId!==session.user.id))return null;
  const userId=session.user.id;
  const permissions=await getRequestEffectivePermissions(userId,tenantId);
  const required = [...(roster ? workflowRolePrerequisites.rosterAudience.keys : keys), ...extra];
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
    const totals = await resolveAppPreviewCounts(tenantId, actor, audience);
    // A large recipient resolution can outlive an administrator's grants.
    if((await previewActor(tenantId,!!season))?.id!==actor || await requireActiveTenantId()!==tenantId)return null;
    return {...totals,units:count,...(roster?{teams:roster.count}:{})};
  }catch{return null}
}

async function resolveAppPreviewCounts(tenantId: string, userId: string, audience: CommunicationAudienceSpec) {
  const totals = audienceCount();
  await resolveCommunicationRecipients({
    tenantId, senderActor: { userId }, context: createOrganisationCommunicationContext(tenantId),
    audience, mode: "PREVIEW", category: "CLUB_INFORMATION", channel: "IN_APP",
  }, { previewRoutes: totals.add });
  const ids = totals.keys();
  const active: string[] = [];
  for (let offset = 0; offset < ids.length; offset += 500) {
    const memberships = await prisma.tenantMembership.findMany({
      where: { tenantId, isActive: true, user: { isActive: true }, userId: { in: ids.slice(offset, offset + 500) } },
      select: { userId: true },
    });
    for (const row of memberships) active.push(row.userId);
  }
  return totals.summary(active);
}

export async function previewTeamSettingsAudience(scope: TeamAudienceScope) {
  const tenantId = await getActiveTenantId();
  if (!tenantId) return { kind: "denied" } as const;
  const actor = await previewActor(tenantId, true, [PERMISSIONS.TEAMS_MANAGE]);
  if (!actor) return { kind: "denied" } as const;

  const ids = await readTeamAudiencePeople(tenantId, scope);
  if (!ids) return { kind: "unavailable" } as const;
  const audience: CommunicationAudienceSpec = { composition: "UNION", components: [] };
  for (let offset = 0; offset < ids.length; offset += 500) {
    audience.components.push({ explicit: { includePersonIds: ids.slice(offset, offset + 500) } });
  }
  const counts = ids.length
    ? await resolveAppPreviewCounts(tenantId, actor.id, audience)
    : { total: 0, viaGuardian: 0 };

  if ((await previewActor(tenantId, true, [PERMISSIONS.TEAMS_MANAGE]))?.id !== actor.id || await getActiveTenantId() !== tenantId) {
    return { kind: "denied" } as const;
  }
  if (!await confirmTeamAudiencePlacement(tenantId, scope)) return { kind: "unavailable" } as const;
  return { kind: "ok", counts } as const;
}
