import { allowsDirect } from "./move-policy";
import type { EventMoveSource } from "./event-move-source";
import type { MatchSource } from "@/lib/matchcenter/match-move-source";
import { prisma } from "@/lib/db/prisma";
import { getWeekplannerWeek } from "@/lib/weekplanner/queries";
import { collectWeekplannerOccupiedResources } from "@/lib/weekplanner/conflict-detection";
import { facilityResourcesShareConflictCapacity } from "@/lib/weekplanner/pitch-capacity-overlap";
import { isoToLocalDate } from "@/lib/planning-hub/planner-time";
import { zonedTimeToUtc } from "./recurrence";
import { calendarSpan, optionsForActivity, minute, shiftDay, type Busy } from "./activity-availability";

export class MoveError extends Error {}
export const members = {
  trainerTeamMembers:{where:{status:"ACTIVE" as const},select:{personId:true}},
  playerSquadMembers:{where:{status:"ACTIVE" as const},select:{personId:true}},
  staffAssignments:{select:{personId:true}},
};
function people(team:{trainerTeamMembers:{personId:string}[]; playerSquadMembers:{personId:string}[]; staffAssignments:{personId:string}[]}) {
  return [...team.trainerTeamMembers,...team.playerSquadMembers,...team.staffAssignments].map(p=>p.personId);
}

export async function trainingSource(tenantId:string,id:string) {
  const s=await prisma.trainingSession.findFirst({
    where:{tenantId,id,status:"SCHEDULED",teamSeason:{team:{tenantId}}},
    select:{id:true,teamSeasonId:true,timezone:true,updatedAt:true,overrideStartAt:true,overrideEndAt:true,
      startAt:true,endAt:true,date:true,participationResponseDueAt:true,
      teamSeason:{select:{teamId:true,displayName:true,...members}}},
  });
  if(!s) throw new MoveError("Training nicht verfügbar.");
  return {...s,start:s.overrideStartAt??s.startAt,end:s.overrideEndAt??s.endAt};
}
type Source=Awaited<ReturnType<typeof trainingSource>> | MatchSource | EventMoveSource;

export async function trainingAvailability(tenantId:string,s:Source,center:string,radius:number) {
  const match="match" in s?s.match:null;
  const extra="event" in s?s:null;
  const ids=new Set("rosters" in s?s.rosters.flatMap(people):people(s.teamSeason));
  const seasonIds="rosters" in s?s.rosters.map(t=>t.id):[s.teamSeasonId];
  const teamIds="teamIds" in s?s.teamIds:[s.teamSeason.teamId];
  if("called" in s)for(const p of s.called)ids.add(p.personId);
  const excluding=match||extra?{id:{not:s.id}}:{};
  const days=Array.from({length:radius*2+3+(extra?calendarSpan(s.start,s.end,s.timezone):0)},(_,i)=>shiftDay(center,i-radius-1));
  const original=isoToLocalDate(s.start,s.timezone);
  const from=zonedTimeToUtc(days[0],"00:00",s.timezone);
  const to=zonedTimeToUtc(shiftDay(days[days.length-1],1),"00:00",s.timezone);
  const windowFor=(dates:string[])=>getWeekplannerWeek(tenantId,{
    from:zonedTimeToUtc(dates[0],"00:00",s.timezone),
    to:zonedTimeToUtc(shiftDay(dates[dates.length-1],1),"00:00",s.timezone),
    days:dates,param:dates[0],nextParam:"",previousParam:"",
  },undefined,s.timezone);
  const personId={in:[...ids]};
  const [week,sourceWeek,shared,events,squads]=await Promise.all([
    windowFor(days),days.includes(original)?null:windowFor([original]),
    prisma.teamSeason.findMany({where:{team:{tenantId},OR:[
      {playerSquadMembers:{some:{personId,status:"ACTIVE"}}},
      {trainerTeamMembers:{some:{personId,status:"ACTIVE"}}},
      {staffAssignments:{some:{personId}}},
    ]},select:{id:true}}),
    prisma.event.findMany({where:{tenantId,...excluding,status:{not:"CANCELLED"},startAt:{lt:to},
      OR:[{endAt:{gt:from}},{endAt:null,startAt:{gte:new Date(+from-90*minute)}}],
      AND:[{OR:[...(extra?.event.clubEventSeriesId ? [{ clubEventSeriesId: extra.event.clubEventSeriesId }] : []),
        {teamSeasonId:{in:seasonIds}},{teamId:{in:teamIds}},
        {tournamentParticipants:{some:{tenantId,teamId:{in:teamIds}}}},
        {clubEventOrganisationalAudienceTeams:{some:{tenantId,teamId:{in:teamIds}}}},
        {participationAudienceEntries:{some:{tenantId,OR:[{personId},{teamId:{in:teamIds}}]}}},
        {participationResponses:{some:{tenantId,personId,status:{not:"NO"}}}}]}]},
      select:{startAt:true,endAt:true}}),
    prisma.matchSquadMember.findMany({where:{personId,matchSquad:{tenantId,event:{tenantId,...excluding,
      status:{not:"CANCELLED"},startAt:{lt:to},OR:[{endAt:{gt:from}},{endAt:null,startAt:{gte:new Date(+from-90*minute)}}]}}},
      select:{matchSquad:{select:{event:{select:{startAt:true,endAt:true}}}}}}),
  ]);
  // Away fixtures do not appear in the home facilities planner.
  if(shared.length){
    events.push(...await prisma.event.findMany({where:{tenantId,...excluding,
      teamSeasonId:{in:shared.map(x=>x.id),notIn:seasonIds},status:{not:"CANCELLED"},
      startAt:{lt:to},OR:[{endAt:{gt:from}},{endAt:null,startAt:{gte:new Date(+from-90*minute)}}]},
      select:{startAt:true,endAt:true}}));
  }
  const source=(sourceWeek??week).days.flatMap(d=>d.items).find(i=>extra?i.type!=="TRAINING"&&i.eventId===s.id:match?i.type==="MATCH"&&i.eventId===s.id:i.type==="TRAINING"&&i.trainingSessionId===s.id);
  if(!source&&(extra?extra.resourceIds.length||extra.event.pitchCode||extra.event.homeDressingRoomCode:!match||match.pitchCode||match.homeDressingRoomCode||match.awayDressingRoomCode))
    throw new MoveError("Belegung im Wochenplan konnte nicht geprüft werden.");
  if(source&&(match||extra)&&(+source.startAt!==+s.start||+source.endAt!==+s.end))
    throw new MoveError("Abweichende Belegung im Wochenplan. Bitte zuerst prüfen.");
  const resources=source?collectWeekplannerOccupiedResources(source):[];
  if(match&&source?.type==="MATCH"&&((match.pitchCode&&!source.pitchAllocations.length)||
    (match.homeDressingRoomCode&&!source.dressingRoomAllocations.length)||(match.awayDressingRoomCode&&!source.awayDressingRoomAllocations.length)))
    throw new MoveError("Platz oder Garderobe nicht eindeutig zugeordnet.");
  if(extra && (extra.resourceIds.some(id=>!resources.some(r=>r.facilityResourceId===id)) ||
    [extra.event.pitchCode, extra.event.homeDressingRoomCode].some(code=>code&&!resources.some(r=>r.code===code))))
    throw new MoveError("Die Anlage ist im Wochenplan nicht vollständig zugeordnet.");
  const teams=new Set([...shared.map(t=>t.id),...seasonIds]);
  const busy:Busy[]=[];
  for(const item of week.days.flatMap(d=>d.items)){
    if(extra?item.type!=="TRAINING"&&item.eventId===s.id:match?item.type==="MATCH"&&item.eventId===s.id:item.type==="TRAINING"&&item.trainingSessionId===s.id) continue;
    const others=item.type==="TOURNAMENT"?item.teamSeasonIds:[item.teamSeasonId];
    if(others.some(id=>id&&teams.has(id))) busy.push({start:+item.startAt,end:+item.endAt,reason:others.some(id=>id&&seasonIds.includes(id))?"team":"people"});
    for(const ref of collectWeekplannerOccupiedResources(item)){
      for(const own of resources){
        if(!facilityResourcesShareConflictCapacity(own,ref))continue;
        // Expand the obstacle by the proposed booking's trailing and leading buffers.
        busy.push({start:+ref.effectiveStartAt-(+own.effectiveEndAt-+s.end),
          end:+ref.effectiveEndAt+(+s.start-+own.effectiveStartAt),reason:own.resourceKind==="PITCH_HALL"?"pitch":"room"});
      }
    }
  }
  for(const event of [...events,...squads.map(x=>x.matchSquad.event)]){
    busy.push({start:+event.startAt,end:event.endAt?+event.endAt:+event.startAt+90*minute,reason:"people"});
  }
  return {busy,people:ids.size,resources:resources.map(r=>r.name).sort(),after:Math.max(Date.now(),Number(s.participationResponseDueAt))};
}

export async function trainingSuggestions(tenantId:string, s:Source, range:2|7) {
  const date=isoToLocalDate(s.start,s.timezone);
  const {busy,people,resources,after}=await trainingAvailability(tenantId,s,date,range);
  const activity="event" in s?s.kind:"match" in s?"match":"training";
  const direct=!resources.length&&allowsDirect(await prisma.tenantMovePolicy.findUnique({where:{tenantId}}),activity,resources);
  return {people,resources,direct,slots:optionsForActivity(s.start,s.end,s.timezone,range,busy,after,"event" in s && s.event.allDay)};
}
