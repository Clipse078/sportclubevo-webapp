import { prisma } from "@/lib/db/prisma";
import { getWeekplannerWeek } from "@/lib/weekplanner/queries";
import { collectWeekplannerOccupiedResources } from "@/lib/weekplanner/conflict-detection";
import { facilityResourcesShareConflictCapacity } from "@/lib/weekplanner/pitch-capacity-overlap";
import { isoToLocalDate } from "@/lib/planning-hub/planner-time";
import { zonedTimeToUtc } from "./recurrence";
import { optionsForActivity, minute, shiftDay, type Busy } from "./activity-availability";

export class MoveError extends Error {}
const members = {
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
type Source=Awaited<ReturnType<typeof trainingSource>>;

export async function trainingAvailability(tenantId:string,s:Source,center:string,radius:number) {
  const ids=new Set(people(s.teamSeason));
  const days=Array.from({length:radius*2+3},(_,i)=>shiftDay(center,i-radius-1));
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
    prisma.event.findMany({where:{tenantId,status:{not:"CANCELLED"},startAt:{lt:to},
      OR:[{endAt:{gt:from}},{endAt:null,startAt:{gte:new Date(+from-90*minute)}}],
      AND:[{OR:[{teamSeasonId:s.teamSeasonId},{teamId:s.teamSeason.teamId}]}]},
      select:{startAt:true,endAt:true}}),
    prisma.matchSquadMember.findMany({where:{personId,matchSquad:{tenantId,event:{tenantId,
      status:{not:"CANCELLED"},startAt:{lt:to},OR:[{endAt:{gt:from}},{endAt:null,startAt:{gte:new Date(+from-90*minute)}}]}}},
      select:{matchSquad:{select:{event:{select:{startAt:true,endAt:true}}}}}}),
  ]);
  const source=(sourceWeek??week).days.flatMap(d=>d.items).find(i=>i.type==="TRAINING"&&i.trainingSessionId===s.id);
  if(!source) throw new MoveError("Belegung des Trainings konnte nicht geprüft werden.");
  const resources=collectWeekplannerOccupiedResources(source);
  const teams=new Set(shared.map(t=>t.id));
  teams.add(s.teamSeasonId);
  const busy:Busy[]=[];
  for(const item of week.days.flatMap(d=>d.items)){
    if(item.type==="TRAINING"&&item.trainingSessionId===s.id) continue;
    const others=item.type==="TOURNAMENT"?item.teamSeasonIds:[item.teamSeasonId];
    if(others.some(id=>id&&teams.has(id))) busy.push({start:+item.startAt,end:+item.endAt,reason:others.includes(s.teamSeasonId)?"team":"people"});
    for(const ref of collectWeekplannerOccupiedResources(item)){
      for(const own of resources){
        if(!facilityResourcesShareConflictCapacity(own,ref))continue;
        // Expand the obstacle by the proposed booking's trailing and leading buffers.
        busy.push({start:+ref.effectiveStartAt-(+own.effectiveEndAt-+source.endAt),
          end:+ref.effectiveEndAt+(+source.startAt-+own.effectiveStartAt),reason:own.resourceKind==="PITCH_HALL"?"pitch":"room"});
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
  return {people,resources,slots:optionsForActivity(s.start,s.end,s.timezone,range,busy,after)};
}
