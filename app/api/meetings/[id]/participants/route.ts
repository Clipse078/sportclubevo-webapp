import { enrichMeetingSubEntitiesWithPersonLabels } from "@/lib/meetings/enrich-meeting-sub-entities";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { auth } from "@/auth";
import { MeetingParticipantStatus } from "@prisma/client";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { requireMeetingAccess } from "@/lib/visibility/visibility-guards";
import { logAuditEvent } from "@/lib/audit/audit-log";
import { resolveMeetingPersonSnapshot } from "@/lib/meetings/meeting-person-payload";

async function requireSession() {
  const session = await auth();
  if (!session?.user) return { ok: false as const, status: 401, error: "Unauthorized" };
  return { ok: true as const, session };
}

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: RouteContext) {
  const check = await requireSession();
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });
  const { id } = await params;
  const actor = await getActorContext(check.session.user, check.session.user?.activeTenantId ?? undefined);
  const guard = await requireMeetingAccess({ actor, id, access: "read" });
  if (!guard.ok) return guard.response;
  const participants = await prisma.meetingParticipant.findMany({
    where: { meetingId: id },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, role: true, status: true, userId: true, personId: true, invitationReply: true, invitationStartsAt: true, proposedStartAt: true },
  });
  if (!actor.tenantId) return NextResponse.json({ participants });
  const enriched = await enrichMeetingSubEntitiesWithPersonLabels(actor.tenantId, {
    participants, agendaItems: [], actions: [], decisions: [],
  });
  return NextResponse.json({ participants: enriched.participants });
}

export async function POST(req: NextRequest, { params }: RouteContext) {
  const check = await requireSession();
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });
  const { id } = await params;
  const actor = await getActorContext(check.session.user, check.session.user?.activeTenantId ?? undefined);
  const guard = await requireMeetingAccess({ actor, id, access: "write" });
  if (!guard.ok) return guard.response;
  const body = await req.json().catch(() => ({}));
  let imageUrl: string | null = null;
  let name = (body?.name ?? "").trim();
  let personId: string | null = body?.personId?.trim() || null;
  let userId: string | null = body?.userId?.trim() || null;

  if (personId && actor.tenantId) {
    const snap = await resolveMeetingPersonSnapshot(actor.tenantId, personId);
    if (!snap) return NextResponse.json({ error: "Person nicht gefunden." }, { status: 400 });
    name = snap.displayName;
    imageUrl = snap.imageUrl ?? null;
    personId = snap.personId;
    userId = snap.userId ?? userId;
  }

  if (!name) return NextResponse.json({ error: "Name ist erforderlich." }, { status: 400 });

  if (personId) {
    const duplicate = await prisma.meetingParticipant.findFirst({
      where: { meetingId: id, personId },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json({ error: "Diese Person ist bereits als Teilnehmer/in erfasst." }, { status: 409 });
    }
  }

  const validStatuses = Object.values(MeetingParticipantStatus);
  const status: MeetingParticipantStatus = validStatuses.includes(body?.status) ? body.status : MeetingParticipantStatus.INVITED;
  try {
    const participant = await prisma.meetingParticipant.create({
      data: { meetingId: id, name, role: body?.role?.trim() || null, status, userId, personId },
      select: { id: true, name: true, role: true, status: true, userId: true, personId: true },
    });
    void logAuditEvent({ actorUserId: actor.userId, module: "meetings", entityId: id, action: "PARTICIPANT_CREATE", after: { participantId: participant.id, name: participant.name } });
    return NextResponse.json({ participant: { ...participant, imageUrl } }, { status: 201 });
  } catch (e) { console.error(e); return NextResponse.json({ error: "Teilnehmer konnte nicht hinzugefügt werden." }, { status: 500 }); }
}
