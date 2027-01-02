import { VisibilityScope } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getPersonallyRelevantTeamIds } from "@/lib/dashboard/personal-context";
import {
  meetingOrganizerContextLabel,
  meetingParticipantContextLabel,
} from "@/lib/dashboard/personal-context";
import type { PersonalProgrammeAdapterContext } from "@/lib/dashboard/personal-context/programme-adapter-contract";
import { formatMeetingLocationDisplay } from "@/lib/meetings/meeting-presence-location";
import { resolveSceMeetingPresentationFromProgramme } from "@/lib/sporting-activity-presentation/canonical/adapters/meeting-programme";
import { buildClubIdentity } from "@/lib/sporting-activity-design";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { TenantProgrammeBranding } from "../tenant-programme-branding";
import { loadMeetingOrganisationalLabelsById } from "../meeting-programme-organisational-labels";
import { canIncludeMeetingInPersonalProgrammeForActor } from "../meeting-projection-access";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { resolveMeetingPersonalRole, type MeetingPersonalRole } from "../meeting-personal-relevance";
import { PROGRAMME_ACTIVITY_GERMAN_TYPE_LABEL } from "@/lib/personal-agenda/programme-activity-german-labels";
import { programmeResourceKey, type PersonalProgrammeItem } from "../personal-programme-types";
import { normalizeMeetingProgrammeStatus } from "../programme-status";

type MeetingProgrammeContext = Omit<PersonalProgrammeAdapterContext, "tenantBranding"> & {
  tenantBranding: TenantProgrammeBranding | Promise<TenantProgrammeBranding>;
};


const meetingSelect = {
  id: true,
  tenantId: true,
  slug: true,
  title: true,
  meetingDate: true,
  location: true,
  status: true,
  visibilityScope: true,
  createdByUserId: true,
  visibleRoleRefs: true,
  visibleUserRefs: true,
  visibleTeamRefs: true,
  visibleOrgUnitRefs: true,
  visiblePersonRefs: true,
  visibleTargetGroupRefs: true,
  plannedDurationMin: true,
} as const;

type MeetingRow = {
  id: string;
  tenantId: string;
  slug: string;
  title: string;
  meetingDate: Date;
  location: string | null;
  status: string;
  visibilityScope: string;
  createdByUserId: string | null;
  visibleRoleRefs: unknown;
  visibleUserRefs: unknown;
  visibleTeamRefs: unknown;
  visibleOrgUnitRefs: unknown;
  visiblePersonRefs: unknown;
  visibleTargetGroupRefs?: unknown;
  plannedDurationMin: number | null;
};

function participantRelationFilter(ctx: MeetingProgrammeContext) {
  const { userId, personId } = ctx.personal;
  if (personId) {
    return {
      some: {
        OR: [{ userId }, { personId }],
      },
    };
  }
  return { some: { userId } };
}

function contextLabelForRole(role: MeetingPersonalRole): string {
  const participantLabel = meetingParticipantContextLabel().label;
  const organizerLabel = meetingOrganizerContextLabel().label;
  if (role === "participant") return participantLabel;
  if (role === "organizer") return organizerLabel;
  return "Meeting · Einladung";
}

function meetingRowToProgrammeItem(
  meeting: MeetingRow,
  role: MeetingPersonalRole,
  options: {
    organisationalContext?: string;
    tenantClubName: string;
    tenantClubLogoUrl: string | null;
  },
): PersonalProgrammeItem {
  const sourceType = "MEETING" as const;
  const contextLabel = contextLabelForRole(role);
  const status = normalizeMeetingProgrammeStatus(meeting.status);
  const canonicalPresentation = resolveSceMeetingPresentationFromProgramme({
    meetingId: meeting.id,
    slug: meeting.slug,
    title: meeting.title,
    meetingDate: meeting.meetingDate,
    location: meeting.location ? formatMeetingLocationDisplay(meeting.location) : meeting.location,
    organisationalContext: options.organisationalContext,
    tenantClub: buildClubIdentity({
      displayName: options.tenantClubName,
      logoUrl: options.tenantClubLogoUrl,
    }),
    status,
    plannedDurationMin: meeting.plannedDurationMin,
  });

  return {
    id: programmeResourceKey(sourceType, meeting.id),
    sourceType,
    startsAt: meeting.meetingDate,
    endsAt: canonicalPresentation.schedule.endAt
      ? new Date(canonicalPresentation.schedule.endAt)
      : null,
    title: meeting.title,
    contextLabel,
    venue: meeting.location?.trim() ? formatMeetingLocationDisplay(meeting.location) : undefined,
    status,
    deepLink: `/vereinsleitung/meetings/${meeting.slug}`,
    typeLabel: PROGRAMME_ACTIVITY_GERMAN_TYPE_LABEL.MEETING,
    eventType: "MEETING",
    ariaLabel: `${PROGRAMME_ACTIVITY_GERMAN_TYPE_LABEL.MEETING}: ${meeting.title}`,
    canonicalPresentation,
  };
}

export async function loadMeetingProgrammeItems(
  ctx: MeetingProgrammeContext,
): Promise<PersonalProgrammeItem[]> {
  const userId = ctx.personal.userId;
  if (!userId || !ctx.personal.hasActiveTenantMembership) {
    return [];
  }

  const visibilityActor = await getActorContext(
    {
      id: ctx.personal.userId,
      roleKeys: [],
      permissionKeys: ctx.permissionKeys,
    },
    ctx.personal.tenantId,
  );
  // A revoked membership or missing live grant cannot yield any meeting projection.
  if (visibilityActor.tenantId !== ctx.personal.tenantId ||
      visibilityActor.userId !== userId ||
      !visibilityActor.permissionKeys.some(key =>
        key === PERMISSIONS.MEETINGS_VIEW || key === PERMISSIONS.MEETINGS_MANAGE)) {
    return [];
  }
  const personallyRelevantTeamIds = getPersonallyRelevantTeamIds(ctx.personal);

  const rangeWhere = {
    gte: ctx.rangeStart,
    lte: ctx.rangeEnd,
  };

  const [participantMeetings, organizerMeetings, visibilityScopedMeetings] = await Promise.all([
    prisma.meeting.findMany({
      where: {
        tenantId: ctx.personal.tenantId,
        status: "PLANNED",
        meetingDate: rangeWhere,
        participants: participantRelationFilter(ctx),
      },
      orderBy: { meetingDate: "asc" },
      select: meetingSelect,
    }),
    prisma.meeting.findMany({
      where: {
        tenantId: ctx.personal.tenantId,
        status: "PLANNED",
        meetingDate: rangeWhere,
        createdByUserId: userId,
      },
      orderBy: { meetingDate: "asc" },
      select: meetingSelect,
    }),
    prisma.meeting.findMany({
      where: {
        tenantId: ctx.personal.tenantId,
        status: "PLANNED",
        meetingDate: rangeWhere,
        visibilityScope: {
          in: [VisibilityScope.RESTRICTED, VisibilityScope.PRIVATE],
        },
      },
      orderBy: { meetingDate: "asc" },
      select: meetingSelect,
    }),
  ]);

  const byId = new Map<
    string,
    { meeting: MeetingRow; role: "participant" | "organizer" | null }
  >();

  for (const meeting of participantMeetings) {
    byId.set(meeting.id, { meeting, role: "participant" });
  }
  for (const meeting of organizerMeetings) {
    const existing = byId.get(meeting.id);
    if (existing?.role === "participant") continue;
    byId.set(meeting.id, { meeting, role: "organizer" });
  }
  for (const meeting of visibilityScopedMeetings) {
    if (!byId.has(meeting.id)) {
      byId.set(meeting.id, { meeting, role: null });
    }
  }

  const relevantMeetings: Array<{ meeting: MeetingRow; personalRole: MeetingPersonalRole }> = [];

  for (const { meeting, role: participantOrOrganizer } of byId.values()) {
    if (!canIncludeMeetingInPersonalProgrammeForActor(visibilityActor, meeting)) {
      continue;
    }

    const personalRole = resolveMeetingPersonalRole(
      meeting,
      participantOrOrganizer,
      ctx.personal,
      personallyRelevantTeamIds,
    );
    if (!personalRole) {
      continue;
    }

    relevantMeetings.push({ meeting, personalRole });
  }

  if (!relevantMeetings.length) return [];

  // Resolve presentation only for visible, personally relevant rows.
  // The branding request may already be in flight; it needn't block data authorization.
  const [organisationalLabels, { displayName: tenantClubName, logoUrl: tenantClubLogoUrl }] =
    await Promise.all([
      loadMeetingOrganisationalLabelsById(
        ctx.personal.tenantId,
        relevantMeetings.map(({ meeting }) => meeting),
      ),
      ctx.tenantBranding,
    ]);
  return relevantMeetings.map(({ meeting, personalRole }) =>
    meetingRowToProgrammeItem(meeting, personalRole, {
      organisationalContext: organisationalLabels.get(meeting.id),
      tenantClubName,
      tenantClubLogoUrl,
    }),
  );
}
