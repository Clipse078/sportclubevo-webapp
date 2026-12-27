import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { ClubEventAudienceAccessError, readLiveClubEventAudienceAccess } from "@/lib/events/club-event-participation-audience-access";
import { Prisma } from "@prisma/client";
import {
  listClubEventAudienceEntries,
  removeClubEventAudienceEntry,
} from "@/lib/events/club-event-participation-audience-service";
import { resolveTenantKeyForCollaboration } from "@/lib/collaboration/resolve-tenant-key";
import { appendClubEventParticipationAudienceCollaboration } from "@/lib/collaboration/club-event/club-event-participation-audience-collaboration";

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

type RouteContext = { params: Promise<{ eventId: string; entryId: string }> };

export async function DELETE(request: Request, context: RouteContext) {
  const session = await auth();
  const tenantId = session?.user?.activeTenantId;
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  if (!session?.user) return json({ error: "Nicht angemeldet." }, 401);
  if (!tenantId || !userId || !(await readLiveClubEventAudienceAccess(tenantId, userId)).canManage) {
    return json({ error: "Kein Zugriff." }, 403);
  }

  const { eventId, entryId } = await context.params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    await removeClubEventAudienceEntry(tenantId, eventId, entryId, userId, session.user.id ?? userId);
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
    return json({ ok: true, entries, ...collaborationPayload, canManage: access.canManage });
  } catch (error) {
    if (error instanceof ClubEventAudienceAccessError) return json({ error: "Kein Zugriff." }, 403);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return json({ error: "Die Zielgruppe wurde geändert. Bitte neu laden." }, 409);
    }
    return json({ error: "Eintrag nicht gefunden oder nicht veränderbar." }, 404);
  }
}
