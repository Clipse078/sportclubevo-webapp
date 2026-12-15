import { prisma } from "@/lib/db/prisma";
import { createPlanningAuthorizationPolicy } from "@/lib/planning/planning-authorization-policy";
import { resolveTenantEventTimezone } from "@/lib/events/tenant-local-datetime";
import { matchTimingToOperationalInput, resolveMatchOperationalInterval } from "@/lib/match/resolve-match-operational-interval";
import { getTenantMatchOperationalPolicyCached } from "@/lib/server/request-cache";
import { MoveError, members } from "@/lib/training/training-availability";

export async function matchSource(tenantId:string,id:string,userId:string) {
  const e=await prisma.event.findFirst({
    where:{id,tenantId,type:"MATCH",source:"MANUAL",status:"SCHEDULED",allDay:false},
    select:{id:true,startAt:true,endAt:true,operationalEndAtOverride:true,updatedAt:true,title:true,
      teamId:true,seasonId:true,teamSeasonId:true,participationResponseDueAt:true,meetingTime:true,
      source:true,reviewStage:true,homeAway:true,pitchCode:true,homeDressingRoomCode:true,awayDressingRoomCode:true,
      tenant:{select:{timezone:true}}}
  });
  if(!e||!e.teamId||e.startAt<=new Date()||(!e.teamSeasonId&&!e.seasonId))throw new MoveError("Nur bevorstehende, manuell geplante Spiele mit Team und Saison können verschoben werden.");
  const allowed=await createPlanningAuthorizationPolicy(prisma).canEditPlanningRecord(
    {tenantId,userId},"match",{teamId:e.teamId,source:e.source,planningStage:e.reviewStage});
  if(!allowed)throw new MoveError("Keine Berechtigung für dieses Spiel.");
  const [teamSeason,called,policy]=await Promise.all([
    prisma.teamSeason.findFirst({where:{team:{tenantId},teamId:e.teamId,...(e.teamSeasonId?{id:e.teamSeasonId}:{seasonId:e.seasonId!})},
      select:{id:true,teamId:true,displayName:true,...members}}),
    prisma.matchSquadMember.findMany({where:{matchSquad:{tenantId,event:{id,tenantId}}},select:{personId:true}}),
    getTenantMatchOperationalPolicyCached(tenantId)
  ]);
  if(!teamSeason)throw new MoveError("Keine passende Teamsaison gefunden.");
  const end=resolveMatchOperationalInterval(matchTimingToOperationalInput(e,policy)).endAt;
  if(!(end>e.startAt))throw new MoveError("Spieldauer fehlt.");
  return {id,updatedAt:e.updatedAt,teamSeasonId:teamSeason.id,teamSeason,
    timezone:resolveTenantEventTimezone(e.tenant?.timezone),start:e.startAt,end,
    participationResponseDueAt:e.participationResponseDueAt,match:e,called};
}
export type MatchSource=Awaited<ReturnType<typeof matchSource>>;
