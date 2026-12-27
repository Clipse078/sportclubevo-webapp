import {clubAuditTime} from "../club-audit-time";
import "server-only";
import { noTenantDenial, tenantRoleGrant } from "../live-tenant-grant";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS,type PermissionKey } from "@/lib/permissions/permissions";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { activeRootedOrgUnitWhere } from "./active-unit-tree";
import { seasonPlacementSelect, scopedSeasonPlacements } from "./season-placement-privacy";
import { publicLabel, reviewedStructure, selectionCounts, type PublicBranch, type Selection } from "./website-projection";

const requiredKeys=[PERMISSIONS.ORG_MANAGE,PERMISSIONS.TEAMS_VIEW,PERMISSIONS.WEBSITE_MANAGE];
export async function reviewAccess(tenantId:string,modifyTeams=false) {
  const needed=modifyTeams?[...requiredKeys,PERMISSIONS.TEAMS_MANAGE]:requiredKeys;
  return authorisedActor(tenantId,needed);
}
export async function staffAccess(tenantId:string,tx?:Pick<Prisma.TransactionClient,"user">) {
  return authorisedActor(tenantId,[PERMISSIONS.ORG_MANAGE,PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.PEOPLE_MANAGE],tx);
}
async function authorisedActor(tenantId:string,needed:PermissionKey[],db:Pick<Prisma.TransactionClient,"user">=prisma) {
  const session=await getRequestAuthSession();
  if(!session || session.user.isImpersonating ||
    (session.user.effectiveUserId && session.user.effectiveUserId!==session.user.id))return false;
  const actor=session.user.id;
  const {tenant}=await getRequestEffectivePermissions(actor,tenantId);
  if(!needed.every(key=>tenant.includes(key)))return false;
  const account=await db.user.findFirst({where:{id:actor,isActive:true,
    tenantMemberships:{some:{tenantId,isActive:true,tenant:{status:"ACTIVE"}}},
    ...noTenantDenial(tenantId,needed),
    AND:needed.map(key=>({userRoles:{some:tenantRoleGrant(tenantId,key)}}))
  },select:{id:true}});
  return account?.id??false;
}

export async function reviewContext() {
  const tenant=await requireActiveTenantId();
  const actor=await reviewAccess(tenant);
  if(!actor)notFound();
  return {tenant,actor};
}

type Review={revision:number;actor:string;approved:boolean;selection:Selection & {sourceVersion?:string;withdrawn?:boolean};snapshot:PublicBranch[];changed:Date};
export async function source(tenant:string,seasonId:string) {
  const [unitRows,records,[row]]=await Promise.all([
    prisma.orgUnit.findMany({where:activeRootedOrgUnitWhere(tenant),
      select:{id:true,name:true,parentId:true,updatedAt:true},orderBy:[{sortOrder:"asc"},{name:"asc"},{id:"asc"}]}),
    prisma.teamSeason.findMany({where:{seasonId,status:"ACTIVE",team:{tenantId:tenant,isActive:true,tenant:{status:"ACTIVE"}}},
      select:{id:true,teamId:true,displayName:true,updatedAt:true,websiteVisible:true,team:{select:{websiteVisible:true,updatedAt:true}},orgUnits:{
        select:{...seasonPlacementSelect,updatedAt:true}
      }},orderBy:[{displayName:"asc"},{id:"asc"}]}),
    prisma.$queryRaw<(Review & {previous:(Selection & {revision:number;structureChanged:boolean})|null})[]>`SELECT current_review.*,
      (SELECT jsonb_build_object('revision',p.revision,'units',p.selection->'units','teams',p.selection->'teams',
        'structureChanged',p.snapshot IS DISTINCT FROM current_review.snapshot)
        FROM "OrgWebsiteReview" p WHERE p.tenant=current_review.tenant AND p.season=current_review.season
        AND p.approved AND p.revision<current_review.revision ORDER BY p.revision DESC LIMIT 1) AS previous
      FROM (SELECT tenant,season,revision,actor,approved,selection,snapshot,changed FROM "OrgWebsiteReview"
        WHERE tenant=${tenant} AND season=${seasonId} ORDER BY revision DESC LIMIT 1) current_review`
  ]);
  const last:Review|undefined=row?{revision:row.revision,actor:row.actor,approved:row.approved,
    selection:row.selection,snapshot:row.snapshot,changed:row.changed}:undefined;
  const previous=row?.previous;
  // A rename, reordering or move can change the reviewed tree with no
  // selection delta. Keep superseded labels entirely inside PostgreSQL.
  const comparison=previous&&last&&Array.isArray(previous.units)&&Array.isArray(previous.teams)?
    {revision:previous.revision,structureChanged:previous.structureChanged,...selectionCounts(previous,last.selection)}:null;
  // Both the parent team and this season must opt in. Never send the
  // parent object to a client or reuse an earlier approval after opt-out.
  const units=unitRows.map(({id,name,parentId})=>({id,name,parentId}));
  const teams=records.map(({id,displayName,team,websiteVisible,orgUnits})=>({
    id,displayName,websiteVisible:websiteVisible===true && team.websiteVisible===true,
    ...scopedSeasonPlacements(tenant,orgUnits)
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
      if(!row?.updatedAt||!row.team.updatedAt||!links||links.length!==1||!links[0].updatedAt||!unitDates.has(links[0].orgUnitId)||
         scopedSeasonPlacements(tenant,row.orgUnits).ownershipConflict)return null;
      stamps.push([id,row.teamId,row.updatedAt,row.team.updatedAt,links[0].orgUnitId,links[0].updatedAt]);
    }
    return JSON.stringify(stamps);
  }
  const fresh=Boolean(last?.selection?.sourceVersion&&version(last.selection)===last.selection.sourceVersion);
  const identities=new Map(records.map(row=>[row.id,row.teamId] as const));
  return {units,teams,last,version,fresh,identities,comparison};
}

// This only proposes a selection in the authenticated editor. Never copy a
// verdict, historical labels or internal parent team IDs to the next season.
export async function suggestSeason(tenant:string,actor:string,from:string,to:string) {
  "use server";
  const ctx=await reviewContext();
  if(tenant!==ctx.tenant||actor!==ctx.actor||typeof from!=="string"||typeof to!=="string"||
    !from||!to||from===to)return null;
  const seasons=await prisma.season.findMany({
    where:{id:{in:[from,to]},teamSeasons:{some:{status:"ACTIVE",team:{tenantId:tenant,isActive:true}}}},
    select:{id:true,startDate:true}
  });
  const prior=seasons.find(s=>s.id===from),current=seasons.find(s=>s.id===to);
  if(!prior||!current||!(prior.startDate<current.startDate))return null;
  const [old,target]=await Promise.all([source(tenant,from),source(tenant,to)]);
  if(target.last||!target.teams.length||!old.fresh||!old.last?.approved||
     !reviewedStructure(old.units,old.teams,old.last))return null;
  const choice=old.last.selection;
  const wanted=new Set(choice.teams);
  const selectedUnits=new Set(choice.units);
  // Never guess a match from a name. A new primary branch, changed public
  // label or incomplete opt-in must be reviewed manually.
  const currentUnits=new Map(target.units.map(u=>[u.id,u] as const));
  if(old.units.some(u=>{
    const next=currentUnits.get(u.id);
    return selectedUnits.has(u.id)&&(!next||u.name!==next.name||u.parentId!==next.parentId);
  }))return null;
  const byIdentity=new Map<string,{name:string;unit:string}>();
  for(const team of old.teams){
    if(!wanted.has(team.id))continue;
    const identity=old.identities.get(team.id);
    const main=team.orgUnits.filter(link=>link.isPrimary);
    if(!identity||byIdentity.has(identity)||main.length!==1||team.ownershipConflict)return null;
    byIdentity.set(identity,{name:team.displayName,unit:main[0].orgUnitId});
  }
  const seen=new Set<string>();
  const teams:string[]=[];
  for(const team of target.teams){
    const identity=target.identities.get(team.id);
    if(!identity||!byIdentity.has(identity))continue;
    if(seen.has(identity))return null;
    seen.add(identity);
    const original=byIdentity.get(identity)!;
    const primary=team.orgUnits.filter(link=>link.isPrimary);
    if(!team.ownershipConflict && team.websiteVisible && publicLabel(team.displayName) && team.displayName===original.name &&
       primary.length===1 && primary[0].orgUnitId===original.unit) teams.push(team.id);
  }
  return {units:choice.units,teams,skipped:choice.teams.length-teams.length};
}

// Timeline is private to the website workspace. Project only the event,
// not the selection, snapshot, internal identity or source stamps.
export async function reviewTimeline(tenant:string,actor:string,season:string){
  const rows=await prisma.$queryRaw<{revision:number;changed:Date;approved:boolean;withdrawn:boolean;mine:boolean;zone:string|null}[]>`
    SELECT revision,changed,approved,(SELECT timezone FROM "Tenant" WHERE id=r.tenant) AS zone,
      actor=${actor} AS mine,
      selection @> '{"withdrawn":true}'::jsonb AS withdrawn
    FROM "OrgWebsiteReview" r
    WHERE tenant=${tenant} AND season=${season}
    ORDER BY revision DESC LIMIT 20`;
  const clock=clubAuditTime(rows[0]?.zone);
  return rows.map(row=>({
    revision:row.revision,changed:row.changed,when:clock.format(row.changed),
    event:row.withdrawn?"Freigabe zurückgezogen":row.approved?"Freigabe":"Entwurf",
    author:row.mine?"Ich":"Vereinsverwaltung"
  }));
}
