import "server-only";
import {prisma} from "@/lib/db/prisma";
import {seasonSummary} from "./season-summary";
import {scopedSeasonPlacements,seasonPlacementSelect} from "./season-placement-privacy";

const activeTeam = (tenantId:string) => ({tenantId,isActive:true,tenant:{status:"ACTIVE" as const}});

// Keep the selector and website preview on the same tenant and default season.
export function orgSeasons(tenantId:string){
  return prisma.season.findMany({
    where:{teamSeasons:{some:{status:"ACTIVE",team:activeTeam(tenantId)}}},
    select:{id:true,name:true,startDate:true},
    orderBy:[{isActive:"desc"},{startDate:"desc"},{id:"asc"}]
  });
}

export async function loadSeasonCounts(tenantId:string,seasonId:string,activeUnits:string[]){
  const rows=await prisma.teamSeason.findMany({
    where:{seasonId,status:"ACTIVE",team:activeTeam(tenantId)},
    select:{orgUnits:{select:seasonPlacementSelect}}
  });
  return seasonSummary(activeUnits,rows.map(row=>scopedSeasonPlacements(tenantId,row.orgUnits)));
}

// Called only after the tenant-wide team assignment gate. Share these rows
// with the counts rather than fetching separate per-team or per-unit totals.
export async function assignmentRows(tenantId:string,seasonId:string) {
  const rows=await prisma.teamSeason.findMany({
    where:{seasonId,status:"ACTIVE",team:activeTeam(tenantId)},
    select:{id:true,displayName:true,orgUnits:{select:seasonPlacementSelect}},
    orderBy:[{displayName:"asc"},{id:"asc"}]
  });
  return rows.map(({id,displayName,orgUnits})=>({id,displayName,...scopedSeasonPlacements(tenantId,orgUnits)}));
}
