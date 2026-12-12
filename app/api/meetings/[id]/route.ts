import { notifyMeetingChange } from "@/lib/calendar/event-invitations";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { MeetingStatus, VisibilityScope } from "@prisma/client";
import { getMeetingById } from "@/lib/meetings/queries";
import { resolveMeetingVisibilityOnUpdate } from "@/lib/meetings/meeting-visibility-payload";
import { meetingAllowlistsForPrisma } from "@/lib/meetings/meeting-visibility";
import { requireMeetingAccess } from "@/lib/visibility/visibility-guards";
import { logAuditEvent } from "@/lib/audit/audit-log";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import {
  loadMeetingTenantTimezone,
  meetingDateTimeLocalRoundTrips,
  parseMeetingDateTimeInput,
} from "@/lib/meetings/meeting-datetime";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const access = await requireStrategicApiContext([
    PERMISSIONS.MEETINGS_VIEW,
    PERMISSIONS.MEETINGS_MANAGE,
  ]);
  if (!access.ok) return access.response;

  const { id } = await params;
  const meeting = await getMeetingById(id, access.context.actor);

  if (!meeting) {
    return NextResponse.json({ error: "Meeting nicht gefunden." }, { status: 404 });
  }

  return NextResponse.json({ meeting });
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  const access = await requireStrategicApiContext([PERMISSIONS.MEETINGS_MANAGE]);
  if (!access.ok) return access.response;

  const { id } = await params;
  const { actor, tenantId } = access.context;

  const guard = await requireMeetingAccess({ actor, id, access: "write" });
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => ({}));
    const validStatuses = Object.values(MeetingStatus);

    const editsVisibility = Object.keys(body ?? {}).some(k=>k === "visibilityScope" || k.startsWith("visible"));
    const visibilityResolved = editsVisibility ? await resolveMeetingVisibilityOnUpdate(
      body,
      guard.entity.visibilityScope as VisibilityScope,
    ) : {ok:true as const,payload:{visibilityScope:undefined,allowlists:undefined}};
    if (!visibilityResolved.ok) {
      return NextResponse.json({ error: visibilityResolved.error }, { status: 400 });
    }
    const visibilityPatch = visibilityResolved.payload;

    let meetingDatePatch: Date | undefined;
    if (body?.meetingDate !== undefined && body?.meetingDate !== null && body?.meetingDate !== "") {
      if (typeof body.meetingDate !== "string") {
        return NextResponse.json({ error: "Ungültiges Datum." }, { status: 400 });
      }
      const tenantTimeZone = await loadMeetingTenantTimezone(tenantId);
      const parsed = parseMeetingDateTimeInput(body.meetingDate, tenantTimeZone);
      if (!parsed) {
        return NextResponse.json({ error: "Ungültiges Datum." }, { status: 400 });
      }
      if (!meetingDateTimeLocalRoundTrips(body.meetingDate, parsed, tenantTimeZone)) {
        return NextResponse.json(
          { error: "Die gewählte Uhrzeit existiert in der Vereinszeitzone nicht (Sommerzeitumstellung)." },
          { status: 400 },
        );
      }
      meetingDatePatch = parsed;
    }

    const before = await prisma.meeting.findFirst({
      where:{ id,tenantId },
      select:{ updatedAt:true, calendarRevision:true, meetingDate:true, status:true, title:true, location:true, plannedDurationMin:true },
    });
    if (!before) return NextResponse.json({error:"Sitzung nicht gefunden."},{status:404});
    const proposal = body?.acceptProposal;
    const stale = () => NextResponse.json({error:"Die Sitzung oder der Vorschlag hat sich geändert. Bitte neu laden."},{status:409});
    if (proposal !== undefined) {
      if (!proposal || typeof proposal.participantId !== "string" || typeof proposal.start !== "string" ||
        body.meetingDate !== undefined || Object.keys(body).length !== 1 ||
        before.status !== "PLANNED" || before.meetingDate <= new Date() ||
        proposal.previous !== before.meetingDate.toISOString()) return stale();
      meetingDatePatch = new Date(proposal.start);
      if (!Number.isFinite(+meetingDatePatch) || meetingDatePatch <= new Date()) return stale();
    }
    const status = validStatuses.includes(body?.status) ? body.status as MeetingStatus : before.status;
    const moved = !!meetingDatePatch && +meetingDatePatch !== +before.meetingDate;
    const location = body?.location === undefined ? before.location : body.location?.trim() || null;
    const duration = body?.plannedDurationMin === undefined ? before.plannedDurationMin
      : Math.max(0,Math.trunc(Number(body.plannedDurationMin))) || null;
    const title = body?.title?.trim() || before.title;
    const cancelled = status === "CANCELLED";
    const changed = moved || status !== before.status || location !== before.location ||
      title !== before.title || duration !== before.plannedDurationMin;
    const notify = changed && before.status === "PLANNED" && status !== "COMPLETED" && before.meetingDate > new Date();
    const updated = await prisma.meeting.update({
      where: { id, tenantId, updatedAt:before.updatedAt, calendarRevision:before.calendarRevision,
        ...(proposal && {participants:{some:{
          id:proposal.participantId, status:"INVITED", invitationReply:"MAYBE",
          invitationStartsAt:before.meetingDate, proposedStartAt:meetingDatePatch,
        }}}),
      },
      data: {
        title, location, status, plannedDurationMin:duration,
        description: body?.description === undefined ? undefined : body.description?.trim() || null,
        meetingDate: meetingDatePatch,
        calendarRevision: changed ? {increment:1} : undefined,
        participants: moved || cancelled ? { updateMany: { where:{}, data:{
          invitationStartsAt:null, invitationReply:null, invitationRepliedAt:null, proposedStartAt:null,
        }}} : undefined,
        attendeeCount: body?.attendeeCount !== undefined ? Number(body.attendeeCount) || null : undefined,
        visibilityScope: visibilityPatch.visibilityScope,
        requiresFourEyeReview:
          typeof body?.requiresFourEyeReview === "boolean"
            ? body.requiresFourEyeReview
            : undefined,
        ...(visibilityPatch.allowlists
          ? meetingAllowlistsForPrisma(visibilityPatch.allowlists)
          : {}),
      },
      select: { id: true, slug: true, title: true, meetingDate:true, calendarRevision:true },
    });

    void logAuditEvent({
      actorUserId: actor.userId,
      module: "meetings",
      entityId: id,
      action: "UPDATE",
      before: { id: guard.entity.id, slug: guard.entity.slug, reviewStage: guard.entity.reviewStage },
      after: { id: updated.id, slug: updated.slug, title: updated.title, meetingDate: updated.meetingDate, proposalId:proposal?.participantId },
    });

    const notifications = notify ? await notifyMeetingChange(tenantId,id,actor.userId,{
      previous:before.meetingDate,previousRevision:before.calendarRevision,sequence:updated.calendarRevision,cancelled,
    }) : undefined;
    return NextResponse.json({ meeting: updated, notifications });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2025") return NextResponse.json({error:"Sitzung wurde geändert. Bitte neu laden."},{status:409});
    console.error("Update meeting failed:", error);
    return NextResponse.json({ error: "Meeting konnte nicht aktualisiert werden." }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const access = await requireStrategicApiContext([PERMISSIONS.MEETINGS_MANAGE]);
  if (!access.ok) return access.response;

  const { id } = await params;
  const { actor, tenantId } = access.context;

  const guard = await requireMeetingAccess({ actor, id, access: "delete" });
  if (!guard.ok) return guard.response;

  try {
    await prisma.meeting.delete({ where: { id, tenantId } });

    void logAuditEvent({
      actorUserId: actor.userId,
      module: "meetings",
      entityId: id,
      action: "DELETE",
      before: { id: guard.entity.id, slug: guard.entity.slug, reviewStage: guard.entity.reviewStage },
      after: null,
    });

    return NextResponse.json({ message: "Meeting wurde gelöscht." });
  } catch (error) {
    console.error("Delete meeting failed:", error);
    return NextResponse.json({ error: "Meeting konnte nicht gelöscht werden." }, { status: 500 });
  }
}
