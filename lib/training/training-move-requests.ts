import type { Prisma } from "@prisma/client";
import { allowsDirect } from "./move-policy";
import { validEventInterval } from "./activity-availability";
import { activeOccurrence } from "@/lib/events/club-occurrence";
import type { EventMoveSource } from "./event-move-source";
import type { MatchSource } from "@/lib/matchcenter/match-move-source";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { notifyPersonalDashboardForTrainingSession } from "@/lib/dashboard/read-model/invalidate-audience";
import { isoToLocalDate } from "@/lib/planning-hub/planner-time";
import { wallClock, conflict } from "./activity-availability";
import { MoveError, trainingAvailability, trainingSource } from "./training-availability";

type Source=Awaited<ReturnType<typeof trainingSource>>;
export function moveFailure(err:unknown){
  if(err instanceof MoveError)return NextResponse.json({error:err.message},{status:409});
  if(err && typeof err==="object"&&"code" in err&&err.code==="P2002"){
    return NextResponse.json({error:"Für diesen Termin ist bereits eine Anfrage offen."},{status:409});
  }
  throw err;
}

export async function coordinator(tenantId:string,userId:string) {
  // Tenant-wide coordinator assignment only. Allocation rights alone also belong to other roles.
  return !!await prisma.userRole.findFirst({where:{tenantId,userId,orgUnitId:null,
    role:{tenantId,isArchived:false,key:{in:["pilot_spielbetrieb_koordinatorin","spielbetrieb_koordinator_"+tenantId]}}},
    select:{id:true}});
}

async function check(tenantId:string,s:Source|MatchSource|EventMoveSource,start:Date,end:Date) {
  if(!Number.isFinite(+start)||!(end>start)||start.getUTCFullYear()>9999||start<=new Date())
    throw new MoveError("Bitte einen gültigen zukünftigen Termin wählen.");
  if(+start===+s.start&&+end===+s.end)throw new MoveError("Bitte einen anderen Termin wählen.");
  const data=await trainingAvailability(tenantId,s,isoToLocalDate(start,s.timezone),0);
  if(+start<=data.after)throw new MoveError("Der Termin muss nach dem Rückmeldeschluss liegen.");
  const reason=conflict(data.busy,+start,+end);
  if(reason)throw new MoveError(({room:"Garderobe",pitch:"Platz oder Halle",team:"Team",people:"Teilnehmende oder Staff"})[reason]+" bereits belegt. Bitte einen anderen Termin wählen.");
  return data.resources;
}

export async function requestMove(tenantId:string,requesterId:string,s:Source,data:Record<string,unknown>|null,direct=false){
  let targetStart=s.startAt,targetEnd=s.endAt;
  if(data){
    const {date,startsAt,endsAt}=data;
    if(typeof date!=="string"||typeof startsAt!=="string"||typeof endsAt!=="string")
      throw new MoveError("Datum und Uhrzeit fehlen.");
    const resolve=wallClock(s.timezone);
    targetStart=new Date(resolve(date,startsAt));
    targetEnd=new Date(resolve(date,endsAt));
  }
  const before=direct?await prisma.trainingMoveRequest.count({where:{tenantId,status:{in:["APPROVED","DIRECT"]}}}):null;
  const resources=await check(tenantId,s,targetStart,targetEnd);
  return submit(s,before,resources,{tenantId,sessionId:s.id,requesterId,
    originalStart:s.start,originalEnd:s.end,sessionVersion:s.updatedAt,targetStart,targetEnd,
    timezone:s.timezone,summary:[s.teamSeason.displayName,...resources].join(" · ")});
}

function matchSummary(s:MatchSource,resources:string[]){
  return ["Spiel",s.match.title,s.teamSeason.displayName,...resources].join(" · ");
}

export async function requestMatchMove(tenantId:string,requesterId:string,s:MatchSource,targetStart:Date,targetEnd:Date,direct=false){
  if(+targetEnd-+targetStart!==+s.end-+s.start || targetStart.getUTCSeconds() || targetStart.getUTCMilliseconds() ||
     !Number.isFinite(+targetStart) || isoToLocalDate(targetStart,s.timezone)!==isoToLocalDate(targetEnd,s.timezone))
    throw new MoveError("Bitte die Spieldauer beibehalten und einen Termin am selben Kalendertag wählen.");
  const before=direct?await prisma.trainingMoveRequest.count({where:{tenantId,status:{in:["APPROVED","DIRECT"]}}}):null;
  const resources=await check(tenantId,s,targetStart,targetEnd);
  return submit(s,before,resources,{tenantId,sessionId:"match:"+s.id,requesterId,
    originalStart:s.start,originalEnd:s.end,sessionVersion:s.updatedAt,targetStart,targetEnd,
    timezone:s.timezone,summary:matchSummary(s,resources)});
}

function eventSummary(s:EventMoveSource,resources:string[]) {
  const label = s.event.clubEventSeriesId ? "Einzeltermin der Serie" : s.kind === "club" ? "Veranstaltung" : "Turnier";
  return (s.event.allDay?"Ganztägig · ":"")+[label, s.event.title, ...resources].join(" · ");
}

export async function requestEventMove(tenantId:string,requesterId:string,s:EventMoveSource,targetStart:Date,targetEnd:Date,direct=false){
  if(!validEventInterval(s,targetStart,targetEnd))throw new MoveError("Bitte Dauer und Anzahl Kalendertage beibehalten.");
  const before=direct?await prisma.trainingMoveRequest.count({where:{tenantId,status:{in:["APPROVED","DIRECT"]}}}):null;
  const resources=await check(tenantId,s,targetStart,targetEnd);
  return submit(s,before,resources,{tenantId,requesterId,sessionId:s.kind+":"+s.id,
    originalStart:s.start,originalEnd:s.end,sessionVersion:s.updatedAt,timezone:s.timezone,
    targetStart,targetEnd,summary:eventSummary(s,resources)});
}

export async function decideMove(tenantId:string,actor:string,id:string,decision:string){
  if(!["APPROVED","REJECTED","WITHDRAWN"].includes(decision))throw new MoveError("Ungültige Entscheidung.");
  const candidate=await prisma.trainingMoveRequest.findFirst({where:{id,tenantId,status:"PENDING"}});
  if(!candidate)throw new MoveError("Anfrage nicht mehr offen.");
  if(decision==="WITHDRAWN"?candidate.requesterId!==actor:candidate.requesterId===actor||!await coordinator(tenantId,actor))
    throw new MoveError("Nur eine andere Spielbetrieb-Koordination kann entscheiden.");
  // Perform pooled planner reads before entering a short write transaction.
  const latestApproval=()=>prisma.trainingMoveRequest.count({where:{tenantId,status:{in:["APPROVED","DIRECT"]}}});
  const before=decision==="APPROVED"?await latestApproval():0;
  const isMatch=candidate.sessionId.startsWith("match:");
  const kind=candidate.sessionId.startsWith("club:")?"club":candidate.sessionId.startsWith("tournament:")?"tournament":null;
  const source=decision!=="APPROVED"?null:kind?
    await (await import("./event-move-source")).eventMoveSource(tenantId,candidate.sessionId.slice(kind.length+1),candidate.requesterId,kind):isMatch?
    await (await import("@/lib/matchcenter/match-move-source")).matchSource(tenantId,candidate.sessionId.slice(6),candidate.requesterId):
    await trainingSource(tenantId,candidate.sessionId);
  if(source){
    if(source.timezone!==candidate.timezone||+source.updatedAt!==+candidate.sessionVersion||+source.start!==+candidate.originalStart||+source.end!==+candidate.originalEnd)
      throw new MoveError("Termin wurde geändert. Bitte neu anfragen.");
    if("event" in source&&!validEventInterval(source,candidate.targetStart,candidate.targetEnd))throw new MoveError("Ungültiger Zeitraum.");
    const resources=await check(tenantId,source,candidate.targetStart,candidate.targetEnd);
    if(("event" in source?eventSummary(source,resources):"match" in source?matchSummary(source,resources):[source.teamSeason.displayName,...resources].join(" · "))!==candidate.summary)
      throw new MoveError("Belegung geändert. Bitte neu anfragen.");
  }
  const sessionId=await prisma.$transaction(async tx=>{
    // Serialise coordinator decisions per tenant, including two requests competing for one slot.
    await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id=${tenantId} FOR UPDATE`;
    const r=await tx.trainingMoveRequest.findFirst({where:{id,tenantId,status:"PENDING"}});
    if(!r)throw new MoveError("Anfrage nicht mehr offen.");
    if(source){
      if(await tx.trainingMoveRequest.count({where:{tenantId,status:{in:["APPROVED","DIRECT"]}}})!==before)
        throw new MoveError("Eine andere Verschiebung wurde bewilligt. Bitte erneut prüfen.");
      await applyMove(tx,tenantId,r,source,actor);
    }
    const updated=await tx.trainingMoveRequest.updateMany({where:{id,tenantId,status:"PENDING"},
      data:{status:decision,decidedBy:actor,decidedAt:new Date()}});
    if(updated.count!==1)throw new MoveError("Anfrage bereits bearbeitet.");
    return r.sessionId;
  },{timeout:15000});
  if(decision==="APPROVED")await invalidateMove(tenantId,sessionId);
}

type MoveSource=Source|MatchSource|EventMoveSource;
type Proposal={tenantId:string;requesterId:string;sessionId:string;originalStart:Date;originalEnd:Date;targetStart:Date;targetEnd:Date;sessionVersion:Date;timezone:string;summary:string};

async function submit(source:MoveSource,before:number|null,resources:string[],data:Proposal){
  if(before===null)return prisma.trainingMoveRequest.create({data});
  const {tenantId,sessionId,requesterId}=data;
  const activity="event" in source?source.kind:"match" in source?"match":"training";
  const row=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id=${tenantId} FOR UPDATE`;
    const policy=await tx.tenantMovePolicy.findUnique({where:{tenantId}});
    if(!policy||!allowsDirect(policy,activity,resources))
      throw new MoveError("Freigabe erforderlich. Bitte Termine neu laden.");
    if(await tx.trainingMoveRequest.count({where:{tenantId,status:{in:["APPROVED","DIRECT"]}}})!==before)
      throw new MoveError("Belegung geändert. Bitte erneut prüfen.");
    // The unique open-request index also prevents bypassing an older pending request.
    const request=await tx.trainingMoveRequest.create({data});
    await applyMove(tx,tenantId,data,source,null);
    const moved=await tx.trainingMoveRequest.update({where:{id:request.id},data:{status:"DIRECT",decidedAt:new Date()}});
    await tx.auditLog.create({data:{tenantId,actorUserId:requesterId,moduleKey:"spielbetrieb",entityType:"TrainingMoveRequest",
      entityId:request.id,action:"MOVE_DIRECT",metadataJson:{activity,revision:policy.revision,sessionId}}});
    return moved;
  });
  await invalidateMove(tenantId,sessionId);
  return row;
}
async function applyMove(tx:Prisma.TransactionClient,tenantId:string,r:Proposal,source:MoveSource,coordinatorId:string|null){
      if(+r.targetStart<=Date.now())throw new MoveError("Termin bereits verstrichen.");
      if("match" in source||"event" in source){
        const e="event" in source?source.event:source.match;
        if(coordinatorId&&!await tx.userRole.findFirst({where:{tenantId,userId:coordinatorId,orgUnitId:null,
          role:{tenantId,isArchived:false,key:{in:["pilot_spielbetrieb_koordinatorin","spielbetrieb_koordinator_"+tenantId]}}},select:{id:true}}))
          throw new MoveError("Keine Koordinationsberechtigung.");
        const shift=(d:Date|null)=>d?new Date(+d+(+r.targetStart-+r.originalStart)):null;
        if("event" in source){
          const result=await tx.event.updateMany({where:{tenantId,id:source.id,type:source.event.type,
            source:"MANUAL",status:"SCHEDULED",updatedAt:source.updatedAt,startAt:source.start,endAt:source.end,
            clubEventSeriesId: source.event.clubEventSeriesId ?? null,
            clubEventOccurrenceDateKey: source.event.clubEventOccurrenceDateKey ?? null,
            ...(source.event.clubEventSeriesId && source.event.clubEventOccurrenceDateKey ? {
              clubEventSeries: { is: {
                ...activeOccurrence(tenantId, source.id, source.event.clubEventOccurrenceDateKey,source.event.allDay),
                occurrences: { none: {
                  tenantId, id: { not: source.id }, status: { not: "CANCELLED" },
                  startAt: { lt: r.targetEnd }, endAt: { gt: r.targetStart },
                } },
              } },
            } : {}),
            allDay:source.event.allDay??false,tournamentBreaks:{none:{}},
            tournamentScheduleVersions:{none:{assignments:{some:{}}}}},
            data:{startAt:r.targetStart,endAt:r.targetEnd,meetingTime:shift(source.event.meetingTime)}});
          if(result.count!==1)throw new MoveError("Termin wurde inzwischen geändert.");
        }else{
        const result=await tx.event.updateMany({where:{tenantId,id:e.id,source:"MANUAL",type:"MATCH",status:"SCHEDULED",
          updatedAt:e.updatedAt,startAt:e.startAt},data:{startAt:r.targetStart,endAt:shift(e.endAt),
          operationalEndAtOverride:shift(source.match.operationalEndAtOverride),meetingTime:shift(e.meetingTime)}});
        if(result.count!==1)throw new MoveError("Spiel wurde inzwischen geändert.");
        }
      }else{
      const s=source;
      const reset=+r.targetStart===+s.startAt&&+r.targetEnd===+s.endAt;
      const date=new Date(isoToLocalDate(r.targetStart,s.timezone)+"T00:00:00Z");
      const result=await tx.trainingSession.updateMany({where:{id:s.id,tenantId,status:"SCHEDULED",updatedAt:s.updatedAt},
        data:{overrideDate:reset||+date===+s.date?null:date,overrideStartAt:reset?null:r.targetStart,overrideEndAt:reset?null:r.targetEnd}});
      if(result.count!==1)throw new MoveError("Training wurde inzwischen geändert.");
      }
}
async function invalidateMove(tenantId:string,sessionId:string){
  const kind=sessionId.startsWith("club:")?"club":sessionId.startsWith("tournament:")?"tournament":null;
  const isMatch=sessionId.startsWith("match:");
  if(kind){
    const notify=await import("@/lib/dashboard/read-model/invalidate-audience");
    const eventId=sessionId.slice(kind.length+1);
    if(kind==="club")void notify.notifyPersonalDashboardForClubEventAudience(tenantId,eventId);
    else void notify.notifyPersonalDashboardForSportingEvent(tenantId,eventId);
  }else if(isMatch){
    const {notifyPersonalDashboardForSportingEvent}=await import("@/lib/dashboard/read-model/invalidate-audience");
    void notifyPersonalDashboardForSportingEvent(tenantId,sessionId.slice(6));
  }else void notifyPersonalDashboardForTrainingSession(tenantId,sessionId);
}
