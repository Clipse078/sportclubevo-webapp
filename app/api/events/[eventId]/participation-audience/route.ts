import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { ClubEventAudienceAccessError, readLiveClubEventAudienceAccess } from "@/lib/events/club-event-participation-audience-access";
import { Prisma } from "@prisma/client";
import {
  addClubEventAudienceEntry,
  listClubEventAudienceEntries,
} from "@/lib/events/club-event-participation-audience-service";
import { ensureClubEventParticipationResponses } from "@/lib/planning/load-club-event-planning-participants";
import { resolveTenantKeyForCollaboration } from "@/lib/collaboration/resolve-tenant-key";
import { appendClubEventParticipationAudienceCollaboration } from "@/lib/collaboration/club-event/club-event-participation-audience-collaboration";
import type { EventParticipationAudienceKind } from "@prisma/client";

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

type RouteContext = { params: Promise<{ eventId: string }> };

function parseKind(value: unknown): EventParticipationAudienceKind | null {
  if (value === "PERSON" || value === "TEAM" || value === "ORG_UNIT" || value === "ROLE") {
    return value;
  }
  return null;
}

export async function GET(_request: Request, context: RouteContext) {
  const session = await auth();
  const tenantId = session?.user?.activeTenantId;
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  if (!session?.user) return json({ error: "Nicht angemeldet." }, 401);
  if (!tenantId || !userId || !(await readLiveClubEventAudienceAccess(tenantId, userId)).canView) {
    return json({ error: "Kein Zugriff." }, 403);
  }

  const { eventId } = await context.params;
  const entries = await listClubEventAudienceEntries(tenantId, eventId);
  const access = await readLiveClubEventAudienceAccess(tenantId, userId);
  if (!access.canView) return json({ error: "Kein Zugriff." }, 403);
  return json({ entries, canManage: access.canManage });
}

export async function POST(request: Request, context: RouteContext) {
  const session = await auth();
  const tenantId = session?.user?.activeTenantId;
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  if (!session?.user) return json({ error: "Nicht angemeldet." }, 401);
  if (!tenantId || !userId || !(await readLiveClubEventAudienceAccess(tenantId, userId)).canManage) {
    return json({ error: "Kein Zugriff." }, 403);
  }

  const { eventId } = await context.params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const kind = parseKind(body?.kind);
  if (!kind) {
    return json({ error: "Ungültige Zielgruppenart." }, 400);
  }

  try {
    await addClubEventAudienceEntry(
      tenantId,
      eventId,
      {
        kind,
        personId: typeof body?.personId === "string" ? body.personId : null,
        teamId: typeof body?.teamId === "string" ? body.teamId : null,
        orgUnitId: typeof body?.orgUnitId === "string" ? body.orgUnitId : null,
        roleId: typeof body?.roleId === "string" ? body.roleId : null,
      },
      userId,
      session.user.id ?? userId,
    );
    await ensureClubEventParticipationResponses(tenantId, eventId);
    const entries = await listClubEventAudienceEntries(tenantId, eventId);
    const tenantKey = await resolveTenantKeyForCollaboration(tenantId);
    const collaborationPayload = userId
      ? await appendClubEventParticipationAudienceCollaboration({
          tenantId,
          tenantKey,
          userId,
          eventId,
          requestBody: body,
        })
      : {};
    const access = await readLiveClubEventAudienceAccess(tenantId, userId);
    if (!access.canView) return json({ error: "Kein Zugriff." }, 403);
    return json({ entries, ...collaborationPayload, canManage: access.canManage }, 201);
  } catch (err) {
    if (err instanceof ClubEventAudienceAccessError) return json({ error: "Kein Zugriff." }, 403);
    if (err instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(err.code)) {
      return json({ error: "Die Zielgruppe wurde geändert. Bitte neu laden." }, 409);
    }
    return json({ error: "Zielgruppe konnte nicht gespeichert werden." }, 422);
  }
}
