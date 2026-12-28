import { meetingCalendarAttachment } from "./meeting-attachment";
import "server-only";
import { accountInitials, resolveAccountIdentityName } from "@/lib/people/identity";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { scheduledMemberEventWhere } from "@/lib/events/member-event-visibility";
import { sendMail } from "@/lib/email/mailer";
import { eventInvitationEmail } from "@/lib/email/templates/event-invitation";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { resolvePublicActionBaseUrl } from "@/lib/server/public-action-base-url";
import { loadPersonalProgramme } from "@/lib/personal-agenda/load-personal-programme";
import { resolveEventParticipationAnchor } from "@/lib/communication/event/event-participation-anchor";
import { resolveClubEventParticipationAnchor } from "@/lib/events/domain-audience/club-event-participation-anchor";
import { listParticipationSubjectPersonIds } from "@/lib/participation/participation-audience-resolution";
import { getUserIdsAuthorizedToRespondForPerson } from "@/lib/participation/authorization";
import { loadEffectivePreferencesForUsers } from "@/lib/notifications/preference-service";
import { matchDayKeyInTimezone } from "@/lib/matchcenter/management-view";
import { formatSportingActivityDetailScheduleParts } from "@/lib/sporting-activity-detail/detail-schedule";
import { buildMeinProgrammKalenderOpenHref } from "@/lib/personal-agenda/mein-programm-url";

export const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

type Audience = { revision?: number; subjects: { userId: string; subjectId: string }[]; teamSeasonId?: string; eventKind?: "MATCH" | "TOURNAMENT" | "TRAINING" | "CLUB_EVENT"; start: Date; userIds: string[]; unlinked: number };

export async function resolveAudience(tenantId: string, key: string, invited?: string[], cancelled = false): Promise<Audience | null> {
  const [kind, id] = key.split(":") as [string, string];
  if (kind === "meeting") {
    const meeting = await prisma.meeting.findFirst({
      where: { tenantId, id, status: cancelled ? "CANCELLED" : "PLANNED" },
      select: { calendarRevision:true, meetingDate: true, participants: {
        where: { status: "INVITED" }, select: { id: true, personId: true, userId: true },
      } },
    });
    if (!meeting) return null;
    const people = await prisma.person.findMany({
      where: { tenantId, isActive: true, id: { in: meeting.participants.flatMap(p => p.personId ? [p.personId] : []) } },
      select: { id: true, userId: true, email: true },
    });
    const byId = new Map(people.map(p => [p.id, p]));
    const links = await prisma.user.findMany({
      where: { isActive: true, tenantMemberships: { some: { tenantId, isActive: true } },
        id: { in: meeting.participants.flatMap(p => p.userId ? [p.userId] : []) } },
      select: { id: true, email: true },
    });
    const emails = new Map(links.map(u => [u.id, u.email.toLowerCase()]));
    const subjects = meeting.participants.flatMap(p => {
      const link = (userId: string) => [{ userId, subjectId: p.id }];
      if (!p.personId) return p.userId ? link(p.userId) : [];
      const person = byId.get(p.personId);
      if (!person) return [];
      if (person.userId) return link(person.userId);
      return p.userId && person.email && emails.get(p.userId) === person.email.trim().toLowerCase() ? link(p.userId) : [];
    });
    const userIds = subjects.map(s => s.userId);
    return { revision:meeting.calendarRevision ?? 0, start: meeting.meetingDate, subjects, userIds, unlinked: meeting.participants.length - userIds.length };
  }

  let anchor;
  let teamSeasonId: string | undefined;
  let eventKind: Audience["eventKind"];
  let start: Date;
  if (kind === "training-session") {
    const session = await prisma.trainingSession.findFirst({
      where: { tenantId, id, status: "SCHEDULED" },
      select: { teamSeasonId: true, startAt: true, overrideStartAt: true, teamSeason: { select: { teamId: true } } },
    });
    if (!session) return null;
    eventKind = "TRAINING";
    teamSeasonId = session.teamSeasonId;
    start = session.overrideStartAt ?? session.startAt;
    anchor = await resolveEventParticipationAnchor({
      tenantId, teamId: session.teamSeason.teamId, teamSeasonId: session.teamSeasonId,
      event: { eventKind: "TRAINING", trainingSessionId: id },
    });
  } else {
    const event = await prisma.event.findFirst({
      where: { tenantId, id, ...scheduledMemberEventWhere() },
      select: { teamId: true, teamSeasonId: true, startAt: true, type: true },
    });
    if (!event) return null;
    start = event.startAt;
    if (event.type === "OTHER") {
      eventKind = "CLUB_EVENT";
      anchor = await resolveClubEventParticipationAnchor({ tenantId, eventId: id });
    } else {
      if (!event.teamId || !event.teamSeasonId || (event.type !== "MATCH" && event.type !== "TOURNAMENT")) return null;
      eventKind = event.type;
      teamSeasonId = event.teamSeasonId;
      anchor = await resolveEventParticipationAnchor({
        tenantId, teamId: event.teamId, teamSeasonId: event.teamSeasonId,
        event: { eventKind: event.type, eventId: id },
      });
    }
  }
  const persons = (await listParticipationSubjectPersonIds({ anchor, preset: invited ? "ALL_INVITEES" : "NOT_RESPONDED" })).filter(id => !invited || invited.includes(id));
  const linked: string[][] = [];
  for (let offset = 0; offset < persons.length; offset += 8) {
    linked.push(...await Promise.all(persons.slice(offset, offset + 8).map(personId =>
      getUserIdsAuthorizedToRespondForPerson(tenantId, personId))));
  }
  const subjects = linked.flatMap((ids,i) => ids.map(userId => ({ userId, subjectId: persons[i]! })));
  return { start, subjects, eventKind, teamSeasonId, userIds: linked.flat(), unlinked: linked.filter(ids => !ids.length).length };
}

function outstandingMeetingReplies(tenantId: string, key: string, start: Date) {
  return {
    meetingId: key.slice(8),
    meeting: { tenantId, status: "PLANNED" as const, meetingDate: start },
    status: "INVITED" as const,
    OR: [
      { invitationStartsAt: null }, { invitationStartsAt: { not: start } },
      { invitationReply: null }, { invitationReply: "OPEN" as const },
    ],
  };
}

export type MeetingChange = {
  previous: Date; previousRevision: number; sequence: number; cancelled: boolean;
};

export function invitationReceipt(tenantId:string, key:string, start:Date, userId:string, revision = 0) {
  return "invite_" + digest([tenantId,key,start,userId,...(revision ? [revision] : [])]);
}

export async function notifyMeetingChange(tenantId:string, id:string, actorUserId:string, change: MeetingChange) {
  try {
    const plan = await prepareInvitations(tenantId, "meeting:" + id, false, change);
    if (!plan || !plan.pending.length) return { sent:0, failed:0 };
    return await deliverInvitations(plan,actorUserId);
  } catch {
    // The meeting transaction has already committed. Do not report a failed edit.
    return { sent:0, failed:1 };
  }
}

async function cancellationRow(tenantId:string, userId:string, key:string, start:Date) {
  // Cancelled meetings disappear from the programme. Reapply the meeting read policy.
  const {resolveLiveTenantActor} = await import("@/lib/permissions/require-strategic-api-context");
  const {getMeetingById} = await import("@/lib/meetings/queries");
  const actor = await resolveLiveTenantActor(tenantId,userId);
  const meeting = actor && await getMeetingById(key.slice(8),actor);
  if (!meeting || meeting.status !== "CANCELLED" || +meeting.meetingDate !== +start) return null;
  return { startsAt:start, endsAt:null, allDay:false, title:meeting.title,
    sourceType:"MEETING" as const, deepLink:"/dashboard/mein-programm", status:"cancelled",
    canonicalPresentation:undefined, venue:undefined };
}

export async function prepareInvitations(tenantId: string, key: string, reminder = false, change?:MeetingChange) {
  if (reminder && !key.startsWith("meeting:")) return null;
  const audience = await resolveAudience(tenantId, key, undefined, change?.cancelled);
  if (!audience || audience.start <= new Date()) return null;
  const ids = [...new Set(audience.userIds)].sort();
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, isActive: true, tenantMemberships: { some: { tenantId, isActive: true } } },
    select: { id: true, email: true }, orderBy: { id: "asc" },
  });
  const preferences = await loadEffectivePreferencesForUsers(prisma, tenantId, ids, "PARTICIPATION_REMINDER");
  const recipients = users.filter(u => preferences.get(u.id)?.emailEnabled && u.email.trim())
    .map(u => ({ ...u, subjectIds: audience.subjects.filter(s => s.userId === u.id).map(s => s.subjectId).sort(), receipt: invitationReceipt(tenantId,key,audience.start,u.id,audience.revision) }));
  if (change) {
    if (change.sequence !== audience.revision) return null;
    const old = await prisma.auditLog.findMany({
      where: { tenantId, entityId:key, action:"EVENT_INVITATION_SENT",
        id: {in:recipients.map(r => invitationReceipt(tenantId,key,change.previous,r.id,change.previousRevision))} },
      select: { id:true, metadataJson:true },
    });
    const original = new Map(old.map(row=>[row.id,row.metadataJson]));
    const pending = recipients.flatMap(r=>{
      const meta = original.get(invitationReceipt(tenantId,key,change.previous,r.id,change.previousRevision));
      if (!meta || typeof meta !== "object" || Array.isArray(meta) || !Array.isArray(meta.subjectIds)) return [];
      const prior = new Set(meta.subjectIds);
      const subjectIds = r.subjectIds.filter(id=>prior.has(id));
      return subjectIds.length ? [{...r,subjectIds,deliveryId:change.cancelled ? "cancel_" + digest(r.receipt) : r.receipt}] : [];
    });
    return {key,tenantId,reminder,change,sequence:change.sequence,pending,start:audience.start,
      version:digest(pending),skipped:ids.length-pending.length,alreadySent:0};
  }
  const receipts = await prisma.auditLog.findMany({
    where: { tenantId, entityId: key, action: "EVENT_INVITATION_SENT", id: { in: recipients.map(r => r.receipt) } },
    select: { id: true, metadataJson: true },
  });
  // Only subjects on the original delivery can be reminded. Reuse its reply link.
  if (reminder) {
    const open = await prisma.meetingParticipant.findMany({
      where: outstandingMeetingReplies(tenantId, key, audience.start),
      select: { id: true },
    });
    const unanswered = new Set(open.map(p => p.id));
    const original = new Map(receipts.map(r => [r.id, r.metadataJson]));
    const eligible = recipients.flatMap(r => {
      const meta = original.get(r.receipt);
      if (!meta || typeof meta !== "object" || Array.isArray(meta) || !Array.isArray(meta.subjectIds)) return [];
      const previous = new Set(meta.subjectIds);
      const subjectIds = r.subjectIds.filter(id => previous.has(id) && unanswered.has(id));
      return subjectIds.length ? [{ ...r, subjectIds, deliveryId: "remind_" + digest(invitationReceipt(tenantId,key,audience.start,r.id)) }] : [];
    });
    const reminded = await prisma.auditLog.findMany({
      where: { tenantId, entityId: key, action: "EVENT_INVITATION_REMINDER_SENT", id: { in: eligible.map(r => r.deliveryId) } },
      select: { id: true },
    });
    const sent = new Set(reminded.map(r => r.id));
    const pending = eligible.filter(r => !sent.has(r.deliveryId));
    return { key, tenantId, reminder, change, sequence:audience.revision ?? 0, pending, start: audience.start, version: digest(["reminder",key,pending]),
      skipped: audience.unlinked + ids.length - eligible.length, alreadySent: sent.size };
  }
  const sent = new Set(receipts.map(r => r.id));
  const pending = recipients.filter(r => !sent.has(r.receipt)).map(r => ({ ...r, deliveryId: r.receipt }));
  return { key, tenantId, reminder, change, sequence:audience.revision ?? 0, pending, start: audience.start, version: digest(pending),
    skipped: audience.unlinked + ids.length - recipients.length, alreadySent: sent.size };
}

type Plan = NonNullable<Awaited<ReturnType<typeof prepareInvitations>>>;

export async function deliverInvitations(plan: Plan, actorUserId: string) {
  const { key, tenantId, start } = plan;
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true, timezone: true } });
  const timeZone = tenant.timezone || "Europe/Zurich";
  const base = resolvePublicActionBaseUrl();
  const crest = await getTenantClubCrestUrlCached(tenantId);
  const [person, account] = await Promise.all([
    prisma.person.findFirst({
      where: { tenantId, userId: actorUserId, isActive: true },
      select: { firstName: true, lastName: true, imageUrl: true },
    }),
    prisma.user.findUnique({
      where: { id: actorUserId }, select: { firstName: true, lastName: true },
    }),
  ]);
  const identity = resolveAccountIdentityName({
    linkedPerson: person, sessionFirstName: account?.firstName,
    sessionLastName: account?.lastName, tenantName: tenant.name,
  });
  const inviter = identity.firstName === "Mein Konto" ? undefined : {
    name: [identity.firstName, identity.lastName].filter(Boolean).join(" "),
    initials: accountInitials(identity.firstName, identity.lastName),
    imageUrl: person?.imageUrl,
  };
  const result = { sent: 0, failed: 0, skipped: plan.skipped, alreadySent: plan.alreadySent };
  // Each recipient must still see this occurrence through their own programme.
  async function deliver(recipient: Plan["pending"][number]) {
    try {
      const cancelled = plan.change?.cancelled ?? false;
      const row = cancelled ? await cancellationRow(tenantId,recipient.id,key,start)
        : (await loadPersonalProgramme({
          tenantId,userId:recipient.id,timeZone,
          from:new Date(+start-1000),to:new Date(+start+1000),
        })).items.find(item=>item.id===key);
      if (!row || (!cancelled && row.status !== "scheduled") || +row.startsAt !== +start || row.startsAt <= new Date()) {
        result.skipped++;
        return;
      }
      const model = row.canonicalPresentation;
      const day = matchDayKeyInTimezone(start, timeZone);
      const { dateLine, timeLine } = formatSportingActivityDetailScheduleParts({
        startAt: start, endAt: row.endsAt ?? null, allDay: row.allDay, fmtCfg: { locale: "de-CH", timezone: timeZone },
      });
      const message = eventInvitationEmail({
        base, inviter, reminder: plan.reminder, receipt: cancelled ? undefined : recipient.receipt,
        change: cancelled ? "cancel" : plan.change ? "update" : undefined,
        previous: plan.change && +plan.change.previous !== +start ? plan.change.previous.toLocaleString("de-CH",{timeZone,dateStyle:"medium",timeStyle:"short"}) : undefined, resourceKey: key, tenant: tenant.name, crest, day,
        title: model?.kind === "MEETING" ? model.meetingTitle : model?.kind === "CLUB_EVENT" ? model.eventTitle : row.title,
        fixture: model?.kind === "MATCH" ? model.fixture : undefined,
        when: [dateLine, timeLine, timeZone].filter(Boolean).join(" · "),
        location: row.sourceType === "MEETING" ? undefined : row.venue,
        href: row.sourceType === "EVENT" ? buildMeinProgrammKalenderOpenHref(day.slice(0, 7), day) : row.deepLink,
      });
      if (plan.reminder) {
        const stillOpen = await prisma.meetingParticipant.findFirst({
          where: { ...outstandingMeetingReplies(tenantId, key, start), id: { in: recipient.subjectIds } },
          select: { id: true },
        });
        if (!stillOpen) { result.skipped++; return; }
      }
      const file = row.sourceType === "MEETING" && !plan.reminder ? meetingCalendarAttachment({
        tenantId, resourceKey:key, start, end:row.endsAt, timeZone, url:new URL(row.deepLink,base).href,
        recipient:recipient.email, sequence:plan.sequence, cancelled,
      }) : undefined;
      const delivery = await sendMail({ ...message, attachments:file ? [file] : undefined, to: recipient.email, idempotencyKey: recipient.deliveryId });
      await prisma.auditLog.upsert({
        where: { id: recipient.deliveryId }, update: {},
        create: { id: recipient.deliveryId, tenantId, actorUserId, moduleKey: "calendar",
          action: cancelled ? "MEETING_CANCELLATION_SENT" : plan.reminder ? "EVENT_INVITATION_REMINDER_SENT" : "EVENT_INVITATION_SENT", entityType: "CalendarEvent", entityId: key,
          metadataJson: { subjectIds: recipient.subjectIds, providerMessageId: delivery.providerMessageId } },
      });
      result.sent++;
    } catch {
      result.failed++;
    }
  }
  for (let offset = 0; offset < plan.pending.length; offset += 2) {
    await Promise.all(plan.pending.slice(offset, offset + 2).map(deliver));
  }
  return result;
}
