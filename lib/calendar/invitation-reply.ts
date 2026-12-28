import "server-only";
import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { invitationReceipt, resolveAudience } from "./event-invitations";
import { replyLabels, type InvitationChoice } from "./invitation-choices";
import { loadPersonalProgramme } from "@/lib/personal-agenda/load-personal-programme";
import { assertActorCanRespondForPerson } from "@/lib/participation/authorization";
import { respondToParticipation } from "@/lib/participation/participation-service";
import { zonedTimeToUtc } from "@/lib/training/recurrence";

export function proposalTime(value: string, timeZone: string, start: Date) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const date = zonedTimeToUtc(value.slice(0,10), value.slice(11), timeZone);
  if (!Number.isFinite(+date) || date <= new Date() || Math.abs(+date - +start) < 60000) return null;
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone, year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23",
  });
  const matches = (offset: number) => formatter.format(+date + offset).replace(" ", "T") === value;
  return matches(0) && !matches(-3600000) && !matches(3600000) ? date : null;
}

export async function invitationContext(tenantId: string, userId: string, receipt: string) {
  if (typeof receipt !== "string" || !/^invite_[a-f0-9]{64}$/.test(receipt)) return null;
  const record = await prisma.auditLog.findFirst({
    where: { id: receipt, tenantId, action: "EVENT_INVITATION_SENT", entityType: "CalendarEvent" },
    select: { entityId: true, metadataJson: true },
  });
  const meta = record?.metadataJson;
  if (!record || !meta || typeof meta !== "object" || Array.isArray(meta) || !Array.isArray(meta.subjectIds)) return null;
  const invited = meta.subjectIds.filter((id): id is string => typeof id === "string");
  const key = record.entityId;
  const id = key.split(":")[1];
  if (!invited.length || !id) return null;
  const active = await prisma.user.findFirst({
    where: { id: userId, isActive: true, tenantMemberships: { some: { tenantId, isActive: true } } }, select: { id: true },
  });
  if (!active) return null;
  const audience = await resolveAudience(tenantId, key, invited);
  if (!audience || audience.start <= new Date() || receipt !== invitationReceipt(tenantId,key,audience.start,userId,audience.revision)) return null;
  const { start, eventKind, teamSeasonId } = audience;
  const ids = audience.subjects.filter(s => s.userId === userId && invited.includes(s.subjectId)).map(s => s.subjectId);
  if (!ids.length) return null;
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name:true,timezone:true } });
  const timeZone = tenant.timezone || "Europe/Zurich";
  const programme = await loadPersonalProgramme({
    tenantId, userId, timeZone, from: new Date(+start - 1000), to: new Date(+start + 1000),
  });
  const row = programme.items.find(item => item.id === key && item.status === "scheduled" && +item.startsAt === +start);
  if (!row) return null;
  const profile = !eventKind ? await prisma.person.findFirst({where:{tenantId,userId,isActive:true},select:{imageUrl:true}}) : null;
  const people = !eventKind
    ? (await prisma.meetingParticipant.findMany({ where:{id:{in:ids}, meetingId:id, meeting:{tenantId},status:"INVITED"}, select:{id:true,name:true} })).map(p=>({...p,imageUrl:profile?.imageUrl}))
    : (await prisma.person.findMany({ where:{tenantId,id:{in:ids},isActive:true},select:{id:true,firstName:true,lastName:true,imageUrl:true} }))
      .map(p => ({ id:p.id, imageUrl:p.imageUrl, name:[p.firstName,p.lastName].filter(Boolean).join(" ") }));
  if (!people.length) return null;
  const when = new Intl.DateTimeFormat("de-CH",{timeZone,dateStyle:"full",timeStyle:"short"}).format(start);
  const title = row.canonicalPresentation?.kind === "MEETING" ? row.canonicalPresentation.meetingTitle : row.title;
  return { id, start, revision:audience.revision, eventKind, teamSeasonId, view: { title, when, tenant:tenant.name, timeZone, people } };
}

export async function recordInvitationReply(tenantId:string, userId:string, receipt:string, subjectId:string, choice:InvitationChoice, local:string, scope:OwnAccountMembershipScope) {
  if (typeof choice !== "string" || !Object.hasOwn(replyLabels, choice)) return false;
  if (!scope || scope.tenantId !== tenantId || scope.userId !== userId || !(await isOwnAccountMembershipActive(prisma,scope))) return false;
  const context = await invitationContext(tenantId,userId,receipt);
  if (!context || !context.view.people.some(p => p.id === subjectId)) return false;
  const { id, start, eventKind, teamSeasonId, view:{timeZone} } = context;
  const proposed = choice === "PROPOSE" ? proposalTime(local,timeZone,start) : null;
  if (choice === "PROPOSE" && !proposed) return false;
  const status = choice === "PROPOSE" ? "MAYBE" : choice;
  if (!eventKind) {
    if (!(await isOwnAccountMembershipActive(prisma,scope))) return false;
    const result = await prisma.meetingParticipant.updateMany({
      where: { id:subjectId, meetingId:id, status:"INVITED", meeting:{tenantId,status:"PLANNED",meetingDate:start,calendarRevision:context.revision} },
      data: { invitationReply:status, invitationStartsAt:start, invitationRepliedAt:new Date(), proposedStartAt:proposed },
    });
    return result.count === 1;
  }
  const actor = await assertActorCanRespondForPerson(tenantId,userId,subjectId);
  const existing = await prisma.participationResponse.findFirst({
    where: { tenantId, personId:subjectId, ...(eventKind === "TRAINING" ? {trainingSessionId:id} : {eventId:id}) },
    select: { note:true },
  });
  const marker = "[SCE Zeitvorschlag] ";
  const note = [...(existing?.note?.split("\n").filter(line => !line.startsWith(marker)) ?? []),
    ...(proposed ? [marker + proposed.toLocaleString("de-CH",{timeZone,dateStyle:"medium",timeStyle:"short"}) + " (" + timeZone + ")"] : []),
  ].join("\n") || null;
  if (eventKind === "CLUB_EVENT") {
    // Club-event participation has its own audience rule, not team-roster authority.
    const current = await invitationContext(tenantId,userId,receipt);
    if (!current || !current.view.people.some(p => p.id === subjectId) ||
        current.eventKind !== eventKind || current.revision !== context.revision || +current.start !== +start) return false;
    const latestActor = await assertActorCanRespondForPerson(tenantId,userId,subjectId);
    if (latestActor.source !== actor.source || latestActor.actorPersonId !== actor.actorPersonId ||
        !(await isOwnAccountMembershipActive(prisma,scope))) return false;
    const data = {status,note,respondedAt:new Date(),responseSource:actor.source,respondedByUserId:userId,updatedByUserId:userId};
    await prisma.participationResponse.upsert({
      where:{personId_eventId:{personId:subjectId,eventId:id},tenantId},
      create:{tenantId,personId:subjectId,eventId:id,eventKind,...data},update:data,
    });
  } else {
    if (!teamSeasonId) return false;
    await respondToParticipation(tenantId,userId,{personId:subjectId,teamSeasonId,status,note,responseSource:actor.source,
      event:eventKind === "TRAINING" ? {eventKind, trainingSessionId:id} : {eventKind,eventId:id}},scope);
  }
  return true;
}
