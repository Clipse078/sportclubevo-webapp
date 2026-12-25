import "server-only";
import {prisma} from "@/lib/db/prisma";
import {seasonSummary} from "./season-summary";

// Keep the selector and website preview on the same tenant and default season.
export function orgSeasons(tenantId:string){
  return prisma.season.findMany({
    where:{teamSeasons:{some:{status:"ACTIVE",team:{tenantId,isActive:true}}}},
    select:{id:true,name:true},
    orderBy:[{isActive:"desc"},{startDate:"desc"},{id:"asc"}]
  });
}

export async function loadSeasonCounts(tenantId:string,seasonId:string,activeUnits:string[]){
  const rows=await prisma.teamSeason.findMany({
    where:{seasonId,status:"ACTIVE",team:{tenantId,isActive:true}},
    select:{orgUnits:{
      where:{tenantId,orgUnit:{tenantId}},
      select:{orgUnitId:true,isPrimary:true}
    }}
  });
  return seasonSummary(activeUnits,rows);
}
