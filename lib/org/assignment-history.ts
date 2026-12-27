import {clubAuditTime} from "../club-audit-time";
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { activeRootedOrgUnitWhere } from "./active-unit-tree";
import { reviewAccess } from "./website-review";
import { unitLabels } from "./unit-outline";
import type { Link } from "./season-links";

const changes = ["org.primary.set", "org.secondary.add", "org.primary.order"];

function links(value:unknown):Link[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(row => {
    if (!row || typeof row.orgUnitId!=="string" || typeof row.isPrimary!=="boolean" ||
        !Number.isSafeInteger(row.displayOrder)) return [];
    return [{orgUnitId:row.orgUnitId,isPrimary:row.isPrimary,displayOrder:row.displayOrder}];
  });
}

function describe(action:string,before:Link[],after:Link[],labels:Map<string,string>){
  const label=(link:Link)=>labels.get(link.orgUnitId)??"Nicht aktive Einheit";
  const main=after.filter(l=>l.isPrimary);
  const prior=before.filter(l=>l.isPrimary);
  if(action==="org.secondary.add"){
    const added=after.find(l=>!l.isPrimary && !before.some(b=>b.orgUnitId===l.orgUnitId));
    return added?"Zusätzlich zugeordnet · "+label(added):"Zusatzzuordnung geändert";
  }
  if(action==="org.primary.order"){
    if(main.length!==1 || prior.length!==1 || main[0].orgUnitId!==prior[0].orgUnitId)
      return "Reihenfolge geändert";
    return label(main[0])+" · Position "+prior[0].displayOrder+" → "+main[0].displayOrder;
  }
  if(main.length!==1)return "Haupteinheit geändert";
  const previous=prior.length?prior.map(label).join(", ")+" → ":"";
  return "Haupteinheit · "+previous+label(main[0]);
}

// Load only on request. A team's seasonal assignment history must never
// expose raw audit entries, identities, deleted labels or other modules.
export async function assignmentHistory(tenant:string,actor:string,season:string,team:string) {
  "use server";
  if(typeof actor!=="string" || !actor || typeof season!=="string" || !season ||
    typeof team!=="string" || !team || team.length>160 || team.includes("\0") ||
    await requireActiveTenantId()!==tenant || await reviewAccess(tenant,true)!==actor)return null;

  const activeTeam=()=>prisma.teamSeason.findFirst({
    where:{id:team,seasonId:season,status:"ACTIVE",team:{tenantId:tenant,isActive:true,tenant:{status:"ACTIVE"}}},
    select:{id:true}
  });
  if(!await activeTeam())return null;
  const entries=await prisma.auditLog.findMany({
    where:{tenantId:tenant,moduleKey:"org",entityType:"TeamSeason",entityId:team,
      metadataJson:{path:["seasonId"],equals:season},action:{in:changes}},
    select:{action:true,createdAt:true,actorUserId:true,beforeJson:true,afterJson:true},
    orderBy:[{createdAt:"desc"},{id:"desc"}],take:20
  });
  const [units,stillActive,stillAllowed,club]=await Promise.all([
    entries.length?prisma.orgUnit.findMany({
      where:activeRootedOrgUnitWhere(tenant),
      select:{id:true,name:true,parentId:true}
    }):[],
    activeTeam(),reviewAccess(tenant,true),
    entries.length?prisma.tenant.findUnique({where:{id:tenant},select:{timezone:true}}):null
  ]);
  if(!stillActive || stillAllowed!==actor)return null;
  const clock=clubAuditTime(club?.timezone);
  const labels=unitLabels(units);
  return entries.map(entry=>({
    at:entry.createdAt.toISOString(),when:clock.format(entry.createdAt),
    author:entry.actorUserId===actor?"Ich":"Vereinsverwaltung",
    event:describe(entry.action,links(entry.beforeJson),links(entry.afterJson),labels)
  }));
}
