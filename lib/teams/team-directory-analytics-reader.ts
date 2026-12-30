import "server-only";
import { prisma } from "@/lib/db/prisma";
import { rosterActor } from "@/lib/org/roster-access";
import { seasonPlacementSelect } from "@/lib/org/season-placement-privacy";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "./player-squad-structural-filter";
import { ANALYTICS_TEAM_LIMIT, ANALYTICS_UNIT_LIMIT, buildTeamDirectoryAnalytics } from "./team-directory-analytics";

/** Additional organisation + people + teams tenant-wide read capability;
 * existing team-only viewers keep the directory but get no analytics payload. */
export async function readTeamDirectoryAnalytics(tenantId: string, seasonId: string) {
  if (!tenantId || !seasonId) return null;
  const actor = await rosterActor(tenantId);
  if (!actor) return null;
  const person = { tenantId, isActive:true };
  const data = await prisma.$transaction(async tx => {
    const [units, rows] = await Promise.all([
      tx.orgUnit.findMany({ where:{tenantId,status:"ACTIVE",archivedAt:null},
        select:{id:true,name:true,parentId:true,status:true,archivedAt:true},
        orderBy:{id:"asc"},take:ANALYTICS_UNIT_LIMIT+1 }),
      tx.teamSeason.findMany({ where:{seasonId,status:"ACTIVE",team:{tenantId,isActive:true,tenant:{status:"ACTIVE"}}},
        orderBy:{id:"asc"},take:ANALYTICS_TEAM_LIMIT+1,
        select:{teamId:true,websiteVisible:true,infoboardVisible:true,
          team:{select:{websiteVisible:true,infoboardVisible:true}},
          orgUnits:{select:seasonPlacementSelect},
          _count:{select:{
            playerSquadMembers:{where:{person,status:{in:[...CURRENT_ROSTER_PLAYER_STATUSES]}}},
            staffAssignments:{where:{person}},
            trainerTeamMembers:{where:{person,status:"ACTIVE"}},
          }},
        } }),
    ]);
    return buildTeamDirectoryAnalytics(tenantId, units, rows);
  }, {isolationLevel:"RepeatableRead"});
  return await rosterActor(tenantId) === actor ? data : null;
}
