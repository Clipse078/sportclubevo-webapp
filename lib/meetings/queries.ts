/**
 * Meeting query helpers — server-only.
 *
 * All queries accept an ActorContext and apply VisibilityScope filtering.
 * RESTRICTED records are pre-fetched and filtered in-app via canSeeEntity().
 * PRIVATE records are filtered at DB level (only creator's rows fetched).
 *
 * 404-masking: getMeetingBySlug() and getMeetingById() return null (not 403)
 * for records the actor cannot see, preventing information disclosure.
 *
 * Roadmap:
 *   - Push RESTRICTED filtering into DB using JSONB @> queries (Phase 2).
 *   - actor.teamIds / actor.personId for visibleTeamRefs / visiblePersonRefs.
 *   - Cache actor.orgUnitIds in JWT to eliminate per-request DB query.
 */

import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { buildVisibilityWhere, applyVisibilityFilter } from "@/lib/visibility/visibility-filter";
import { enrichMeetingSubEntitiesWithPersonLabels } from "@/lib/meetings/enrich-meeting-sub-entities";
import { sortMeetingsForList } from "@/lib/meetings/meeting-list-sort";
import type { MeetingSubEntities } from "@/lib/meetings/meeting-sub-entities-types";

export type { MeetingSubEntities } from "@/lib/meetings/meeting-sub-entities-types";

const MEETING_CARD_SELECT = {
  id: true,
  slug: true,
  title: true,
  meetingDate: true,
  location: true,
  attendeeCount: true,
  plannedDurationMin: true,
  status: true,
  reviewStage: true,
  visibilityScope: true,
  createdByUserId: true,
  visibleRoleRefs: true,
  visibleUserRefs: true,
  visibleTeamRefs: true,
  visibleOrgUnitRefs: true,
  visiblePersonRefs: true,
  // Phase D: target group visibility refs
  visibleTargetGroupRefs: true,
} as const;

export const MEETING_LIST_SELECT = {
  ...MEETING_CARD_SELECT,
  description: true,
  conductedAt: true,
  closedAt: true,
  protocolApprovalRequired: true,
  protocolApprovalRule: true,
  protocolApproverPersonIds: true,
  protocolContentRevision: true,
  lastReopenReason: true,
  requiresFourEyeReview: true,
} as const;

function meetingListQuery(actor: ActorContext) {
  if (!actor.tenantId || !actor.permissionKeys.some((key) =>
    ["meetings.view", "meetings.manage"].includes(key),
  )) return null;
  return {
    where: { tenantId: actor.tenantId, ...buildVisibilityWhere(actor) },
    orderBy: { meetingDate: "desc" as const },
  };
}

export async function getMeetings(actor: ActorContext) {
  const query = meetingListQuery(actor);
  if (!query) return [];
  const rows = await prisma.meeting.findMany({ ...query, select: MEETING_LIST_SELECT });
  return sortMeetingsForList(applyVisibilityFilter(rows, actor));
}

// Skip protocol and description fields while retaining every visibility reference.
export async function getMeetingCards(actor: ActorContext) {
  const query = meetingListQuery(actor);
  if (!query) return [];
  const rows = await prisma.meeting.findMany({ ...query, select: MEETING_CARD_SELECT });
  return sortMeetingsForList(applyVisibilityFilter(rows, actor));
}

/** Only planned, upcoming meetings can appear on the leadership overview. */
export async function getNextPlannedMeeting(actor: ActorContext, now: Date) {
  const query = meetingListQuery(actor);
  if (!query) return null;

  // A restricted row may sort ahead of the first meeting the actor can see.
  // Keep every visibility reference and choose the first row after filtering.
  const candidates = await prisma.meeting.findMany({
    where: { ...query.where, status: "PLANNED", meetingDate: { gte: now } },
    orderBy: { meetingDate: "asc" },
    select: MEETING_CARD_SELECT,
  });
  const next = applyVisibilityFilter(candidates, actor)[0];
  if (!next) return null;
  const { slug, title, meetingDate, location } = next;
  return { slug, title, meetingDate, location };
}

const MEETING_DETAIL_SELECT = {
  ...MEETING_LIST_SELECT,
  reviewedByUserId: true,
  reviewedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function getMeetingBySlug(slug: string, actor: ActorContext) {
  if (
    !actor.tenantId ||
    !actor.permissionKeys.some((key) =>
      ["meetings.view", "meetings.manage"].includes(key),
    )
  ) return null;
  const meeting = await prisma.meeting.findFirst({
    where: { slug, tenantId: actor.tenantId },
    select: MEETING_DETAIL_SELECT,
  });
  if (!meeting) return null;
  // 404-mask: return null if actor cannot see this record
  if (!canSeeMeeting(meeting, actor)) return null;
  return meeting;
}

export async function getMeetingById(id: string, actor: ActorContext) {
  if (
    !actor.tenantId ||
    !actor.permissionKeys.some((key) =>
      ["meetings.view", "meetings.manage"].includes(key),
    )
  ) return null;
  const meeting = await prisma.meeting.findFirst({
    where: { id, tenantId: actor.tenantId },
    select: MEETING_DETAIL_SELECT,
  });
  if (!meeting) return null;
  if (!canSeeMeeting(meeting, actor)) return null;
  return meeting;
}

// Re-export the check so API route handlers can call it without re-fetching
import { canSeeEntity } from "@/lib/visibility/visibility-filter";
export function canSeeMeeting(
  meeting: { visibilityScope: string; createdByUserId: string | null; visibleRoleRefs: unknown; visibleUserRefs: unknown; visibleTeamRefs: unknown; visibleOrgUnitRefs: unknown; visiblePersonRefs: unknown },
  actor: ActorContext,
) {
  return canSeeEntity(meeting as Parameters<typeof canSeeEntity>[0], actor);
}

export async function getMeetingSubEntities(
  meetingId: string,
  tenantId?: string | null,
): Promise<MeetingSubEntities> {
  const [agendaItems, decisions, actions, participants] = await Promise.all([
    prisma.meetingAgendaItem.findMany({
      where: { meetingId },
      orderBy: [{ orderIndex: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        title: true,
        notes: true,
        owner: true,
        ownerPersonId: true,
        durationMin: true,
        initiativeId: true,
        orderIndex: true,
        status: true,
        sourceAgendaItemId: true,
        initiative: {
          select: {
            id: true,
            slug: true,
            title: true,
            summary: true,
            description: true,
            status: true,
          },
        },
      },
    }),
    prisma.meetingDecision.findMany({
      where: { meetingId },
      orderBy: [{ orderIndex: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        title: true,
        description: true,
        rationale: true,
        status: true,
        owner: true,
        ownerPersonId: true,
        orderIndex: true,
        sourceAgendaItemId: true,
        approvalRequired: true,
        approvalRule: true,
        approverPersonIds: true,
        approvalStatus: true,
        approvalContentRevision: true,
        linkedRefs: true,
      },
    }),
    prisma.meetingAction.findMany({
      where: { meetingId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        title: true,
        description: true,
        expectedOutcome: true,
        owner: true,
        ownerPersonId: true,
        dueDate: true,
        status: true,
        linkedRefs: true,
        createdAt: true,
      },
    }),
    prisma.meetingParticipant.findMany({
      where: { meetingId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, role: true, status: true, userId: true, personId: true, invitationReply: true, invitationStartsAt: true, proposedStartAt: true },
    }),
  ]);
  const base: MeetingSubEntities = { agendaItems, decisions, actions, participants };
  if (tenantId) {
    return enrichMeetingSubEntitiesWithPersonLabels(tenantId, base);
  }
  return base;
}

export type MeetingCardItem = Awaited<ReturnType<typeof getMeetingCards>>[number];
export type MeetingListItem = Awaited<ReturnType<typeof getMeetings>>[number];
export type MeetingDetail = Awaited<ReturnType<typeof getMeetingBySlug>>;

/**
 * Non-null meeting from getMeetingBySlug — used as prop type across
 * detail sub-cards so they can display live DB data when available.
 */
export type MeetingLiveData = NonNullable<MeetingDetail>;
