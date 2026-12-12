import "server-only";
import { accountInitials, resolveAccountIdentityName } from "@/lib/people/identity";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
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

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

type Audience = { start: Date; userIds: string[]; unlinked: number };

async function resolveAudience(tenantId: string, key: string): Promise<Audience | null> {
  const [kind, id] = key.split(":") as [string, string];
  if (kind === "meeting") {
    const meeting = await prisma.meeting.findFirst({
      where: { tenantId, id, status: "PLANNED" },
      select: { meetingDate: true, participants: {
        where: { status: "INVITED" }, select: { personId: true, userId: true },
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
    const userIds = meeting.participants.flatMap(p => {
      if (!p.personId) return p.userId ? [p.userId] : [];
      const person = byId.get(p.personId);
      if (!person) return [];
      if (person.userId) return [person.userId];
      return p.userId && person.email && emails.get(p.userId) === person.email.trim().toLowerCase() ? [p.userId] : [];
    });
    return { start: meeting.meetingDate, userIds, unlinked: meeting.participants.length - userIds.length };
  }

  let anchor;
  let start: Date;
  if (kind === "training-session") {
    const session = await prisma.trainingSession.findFirst({
      where: { tenantId, id, status: "SCHEDULED" },
      select: { teamSeasonId: true, startAt: true, overrideStartAt: true, teamSeason: { select: { teamId: true } } },
    });
    if (!session) return null;
    start = session.overrideStartAt ?? session.startAt;
    anchor = await resolveEventParticipationAnchor({
      tenantId, teamId: session.teamSeason.teamId, teamSeasonId: session.teamSeasonId,
      event: { eventKind: "TRAINING", trainingSessionId: id },
    });
  } else {
    const event = await prisma.event.findFirst({
      where: { tenantId, id, status: "SCHEDULED", reviewStage: { in: ["APPROVED", "PUBLISHED"] } },
      select: { teamId: true, teamSeasonId: true, startAt: true, type: true },
    });
    if (!event) return null;
    start = event.startAt;
    if (event.type === "OTHER") {
      anchor = await resolveClubEventParticipationAnchor({ tenantId, eventId: id });
    } else {
      if (!event.teamId || !event.teamSeasonId || (event.type !== "MATCH" && event.type !== "TOURNAMENT")) return null;
      anchor = await resolveEventParticipationAnchor({
        tenantId, teamId: event.teamId, teamSeasonId: event.teamSeasonId,
        event: { eventKind: event.type, eventId: id },
      });
    }
  }
  const persons = await listParticipationSubjectPersonIds({ anchor, preset: "NOT_RESPONDED" });
  const linked: string[][] = [];
  for (let offset = 0; offset < persons.length; offset += 8) {
    linked.push(...await Promise.all(persons.slice(offset, offset + 8).map(personId =>
      getUserIdsAuthorizedToRespondForPerson(tenantId, personId))));
  }
  return { start, userIds: linked.flat(), unlinked: linked.filter(ids => !ids.length).length };
}

export async function prepareInvitations(tenantId: string, key: string) {
  const audience = await resolveAudience(tenantId, key);
  if (!audience || audience.start <= new Date()) return null;
  const ids = [...new Set(audience.userIds)].sort();
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, isActive: true, tenantMemberships: { some: { tenantId, isActive: true } } },
    select: { id: true, email: true }, orderBy: { id: "asc" },
  });
  const preferences = await loadEffectivePreferencesForUsers(prisma, tenantId, ids, "PARTICIPATION_REMINDER");
  const recipients = users.filter(u => preferences.get(u.id)?.emailEnabled && u.email.trim())
    .map(u => ({ ...u, receipt: "invite_" + digest([tenantId, key, audience.start, u.id]) }));
  const receipts = await prisma.auditLog.findMany({
    where: { tenantId, action: "EVENT_INVITATION_SENT", id: { in: recipients.map(r => r.receipt) } },
    select: { id: true },
  });
  const sent = new Set(receipts.map(r => r.id));
  const pending = recipients.filter(r => !sent.has(r.receipt));
  return { key, tenantId, pending, start: audience.start, version: digest(pending),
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
      const programme = await loadPersonalProgramme({
        tenantId, userId: recipient.id, timeZone,
        from: new Date(+start - 1000), to: new Date(+start + 1000),
      });
      const row = programme.items.find(item => item.id === key);
      if (!row || row.status !== "scheduled" || +row.startsAt !== +start || row.startsAt <= new Date()) {
        result.skipped++;
        return;
      }
      const model = row.canonicalPresentation;
      const day = matchDayKeyInTimezone(start, timeZone);
      const { dateLine, timeLine } = formatSportingActivityDetailScheduleParts({
        startAt: start, endAt: row.endsAt ?? null, allDay: row.allDay, fmtCfg: { locale: "de-CH", timezone: timeZone },
      });
      const message = eventInvitationEmail({
        base, inviter, resourceKey: key, tenant: tenant.name, crest, day,
        title: model?.kind === "MEETING" ? model.meetingTitle : model?.kind === "CLUB_EVENT" ? model.eventTitle : row.title,
        fixture: model?.kind === "MATCH" ? model.fixture : undefined,
        when: [dateLine, timeLine, timeZone].filter(Boolean).join(" · "),
        location: row.sourceType === "MEETING" ? undefined : row.venue,
        href: row.sourceType === "EVENT" ? buildMeinProgrammKalenderOpenHref(day.slice(0, 7), day) : row.deepLink,
      });
      const delivery = await sendMail({ ...message, to: recipient.email, idempotencyKey: recipient.receipt });
      await prisma.auditLog.upsert({
        where: { id: recipient.receipt }, update: {},
        create: { id: recipient.receipt, tenantId, actorUserId, moduleKey: "calendar",
          action: "EVENT_INVITATION_SENT", entityType: "CalendarEvent", entityId: key,
          metadataJson: { providerMessageId: delivery.providerMessageId } },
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
