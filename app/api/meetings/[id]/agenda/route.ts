import { withMeetingOwnerImages } from "@/lib/meetings/enrich-meeting-sub-entities";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { auth } from "@/auth";
import { MeetingAgendaItemStatus } from "@prisma/client";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { requireMeetingAccess } from "@/lib/visibility/visibility-guards";
import { logAuditEvent } from "@/lib/audit/audit-log";
import { canEditMeetingDocumentation } from "@/lib/meetings/meeting-workspace-lock";
import { normalizeAgendaDurationMin } from "@/lib/meetings/agenda-duration";
import { resolveMeetingAgendaInitiativeLink } from "@/lib/meetings/meeting-initiative-link";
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

  const items = await prisma.meetingAgendaItem.findMany({
    where: { meetingId: id },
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
      initiative: { select: { id: true, slug: true, title: true, status: true } },
    },
  });
  return NextResponse.json({ items: await withMeetingOwnerImages(actor.tenantId, items) });
}

export async function POST(req: NextRequest, { params }: RouteContext) {
  const check = await requireSession();
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { id } = await params;
  const actor = await getActorContext(check.session.user, check.session.user?.activeTenantId ?? undefined);
  const guard = await requireMeetingAccess({ actor, id, access: "write" });
  if (!guard.ok) return guard.response;

  const body = await req.json().catch(() => ({}));
  const title = (body?.title ?? "").trim();
  if (!title) return NextResponse.json({ error: "Titel ist erforderlich." }, { status: 400 });

  const validStatuses = Object.values(MeetingAgendaItemStatus);
  const status: MeetingAgendaItemStatus = validStatuses.includes(body?.status)
    ? body.status : MeetingAgendaItemStatus.OPEN;

  let owner = body?.owner?.trim() || null;
  let ownerPersonId: string | null = body?.ownerPersonId?.trim() || null;
  if (ownerPersonId && actor.tenantId) {
    const snap = await resolveMeetingPersonSnapshot(actor.tenantId, ownerPersonId);
    if (!snap) return NextResponse.json({ error: "Person nicht gefunden." }, { status: 400 });
    owner = snap.displayName;
    ownerPersonId = snap.personId;
  }

  let initiativeId: string | null = null;
  try {
    const link = await resolveMeetingAgendaInitiativeLink(actor, body?.initiativeId);
    initiativeId = link.initiativeId;
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Ungültiges Vorhaben." }, { status: 400 });
  }

  const sourceAgendaItemId =
    typeof body?.sourceAgendaItemId === "string" ? body.sourceAgendaItemId.trim() || null : null;

  try {
    const item = await prisma.meetingAgendaItem.create({
      data: {
        meetingId: id,
        title,
        notes: body?.notes?.trim() || null,
        owner,
        ownerPersonId,
        durationMin: normalizeAgendaDurationMin(body?.durationMin),
        initiativeId,
        sourceAgendaItemId,
        orderIndex: body?.orderIndex ?? 0,
        status,
        createdByUserId: actor.userId,
      },
      select: { id: true, title: true, status: true },
    });
    void logAuditEvent({ actorUserId: actor.userId, module: "meetings", entityId: id, action: "AGENDA_CREATE", after: { itemId: item.id, title: item.title } });
    return NextResponse.json({ item }, { status: 201 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Traktandum konnte nicht erstellt werden." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const check = await requireSession();
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { id } = await params;
  const actor = await getActorContext(check.session.user, check.session.user?.activeTenantId ?? undefined);
  const guard = await requireMeetingAccess({ actor, id, access: "write" });
  if (!guard.ok) return guard.response;

  const body = await req.json().catch(() => ({}));

  const before: unknown = body?.before;
  const after: unknown = body?.after;
  if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length ||
      new Set(before).size !== before.length || new Set(after).size !== after.length ||
      !before.every(key => typeof key === "string") ||
      !after.every(key => typeof key === "string" && before.includes(key))) {
    return NextResponse.json({error:"Reihenfolge ungültig."},{status:400});
  }
  try {
    const result = await prisma.$transaction(async tx => {
      const meeting = await tx.meeting.findFirst({
        where: { id, tenantId: actor.tenantId! },
        select: { status: true, reviewStage: true, protocolApprovalRequired: true },
      });
      if (!meeting) return "missing" as const;
      if (!canEditMeetingDocumentation(meeting)) return "locked" as const;
      const rows = await tx.meetingAgendaItem.findMany({
        where:{meetingId:id}, orderBy:[{orderIndex:"asc"},{createdAt:"asc"}], select:{id:true,orderIndex:true}
      });
      if (rows.length !== before.length || rows.some((row,i) => row.id !== before[i])) return "stale" as const;
      const positions = new Map(rows.map(row => [row.id,row.orderIndex]));
      for (const [orderIndex,key] of after.entries()) {
        if (positions.get(key) !== orderIndex) {
          await tx.meetingAgendaItem.update({where:{id:key,meetingId:id},data:{orderIndex}});
        }
      }
      return "saved" as const;
    }, { isolationLevel:"Serializable" });
    if (result === "missing") return NextResponse.json({error:"Meeting nicht gefunden."},{status:404});
    if (result === "locked") return NextResponse.json({error:"Sitzung ist schreibgeschützt."},{status:409});
    if (result === "saved") {
      void logAuditEvent({actorUserId:actor.userId,module:"meetings",entityId:id,action:"AGENDA_REORDER",before:{ids:before},after:{ids:after}});
      return NextResponse.json({ok:true});
    }
  } catch (error) {
    if ((error as {code?:string}).code !== "P2034") {
      return NextResponse.json({error:"Reihenfolge konnte nicht gespeichert werden."},{status:500});
    }
  }
  return NextResponse.json({error:"Traktanden wurden geändert. Bitte neu laden."},{status:409});
}
