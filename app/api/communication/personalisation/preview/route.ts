import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { validateCommunicationContextRef } from "@/lib/communication/platform/communication-context";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import { validateCommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-validation";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import { previewPersonalisationForRecipient } from "@/lib/communication/personalisation/personalisation-engine";
import { assertPersonalisationPreviewRecipientAuthorized } from "@/lib/communication/personalisation/personalisation-authorization";
import { validatePersonalisationTemplate } from "@/lib/communication/personalisation/personalisation-engine";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS } from "@/lib/communication/direct/route-access";
import {
  requireClubCommunicationEngagementDetail,
  requireClubCommunicationSend,
} from "@/lib/communication/club/club-communication-authorization";
import { requireTeamCommunicationSend } from "@/lib/communication/team/team-communication-authorization";
import { resolveTeamIdForEventContextRef } from "@/lib/communication/event/event-participation-anchor";
import { isPublicationPurpose, publicationPurposeBlock } from "@/lib/communication/preferences/publication-purpose";
import { prisma } from "@/lib/db/prisma";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const tenant = await getActiveTenant();
  if (!tenant || tenant.id !== session.user.activeTenantId) {
    return NextResponse.json({ error: "Tenant fehlt." }, { status: 400 });
  }
  const tenantId = tenant.id;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Vorschau prüfen." }, { status: 400 });
  }
  const subject = typeof body.subject === "string" ? body.subject : null;
  const bodyText = typeof body.bodyText === "string" ? body.bodyText : "";
  if (!bodyText.trim()) {
    return NextResponse.json({ error: "Inhalt fehlt." }, { status: 400 });
  }

  const contextRef = body.contextRef as CommunicationContextRef;
  const audience = body.audience as CommunicationAudienceSpec;
  try {
    if (!contextRef || validateCommunicationContextRef(tenantId, contextRef) ||
      !audience || validateCommunicationAudienceSpec(audience)) {
      return NextResponse.json({ error: "Kontext oder Zielgruppe prüfen." }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Kontext oder Zielgruppe prüfen." }, { status: 400 });
  }
  const communicationKind = typeof body.communicationKind === "string" ? body.communicationKind : null;
  const purpose: unknown = body.purpose;
  if (purpose !== undefined && (!isPublicationPurpose(purpose) || contextRef.kind !== "ORGANISATION")) {
    return NextResponse.json({ error: "Bitte den Zweck der Nachricht prüfen." }, { status: 400 });
  }
  const category = purpose === "CLUB_INFORMATION" ? "CLUB_INFORMATION" : personalisationPreviewCategory(contextRef, communicationKind);

  const subjectPersonId = typeof body.subjectPersonId === "string" ? body.subjectPersonId.trim() : "";
  if (!subjectPersonId) {
    return NextResponse.json({ error: "subjectPersonId erforderlich." }, { status: 400 });
  }

  try {
    await requirePreviewContextAccess({ tenantId, tenantKey: tenant.key, userId: session.user.id }, contextRef);
    const restriction = publicationPurposeBlock(purpose === undefined ? null : { purpose }, audience);
    if (restriction) return NextResponse.json({ error: restriction.message }, { status: 422 });
    await assertPersonalisationPreviewRecipientAuthorized({
      tenantId,
      senderUserId: session.user.id,
      audience,
      contextRef,
      category,
      subjectPersonId,
    });
  } catch {
    return NextResponse.json({ error: "Empfängervorschau nicht verfügbar." }, { status: 403 });
  }

  const validation = validatePersonalisationTemplate({ subject, bodyText, contextRef });

  const preview = await previewPersonalisationForRecipient({
    tenantId,
    contextRef,
    subject,
    bodyText,
    subjectPersonId,
    senderUserId: session.user.id,
    communicationKind,
  });

  return NextResponse.json({ ...preview, validation }, { headers: { "Cache-Control": "private, no-store" } });
}

async function requirePreviewContextAccess(
  actor: { tenantId: string; tenantKey: string; userId: string },
  context: CommunicationContextRef,
) {
  if (context.kind === "SYSTEM") throw new Error("Preview context unavailable");
  if (context.kind === "DIRECT") {
    await requireAnyPermission(DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS);
    return;
  }
  if (context.kind === "TEAM") {
    await requireTeamCommunicationSend({ ...actor, teamId: context.teamId });
    return;
  }
  if (context.kind === "EVENT") {
    const teamId = await resolveTeamIdForEventContextRef({ tenantId: actor.tenantId, contextEventId: context.eventId });
    if (teamId) {
      await requireTeamCommunicationSend({ ...actor, teamId });
      return;
    }
    const event = await prisma.event.findFirst({
      where: { tenantId: actor.tenantId, id: context.eventId, teamId: null },
      select: { id: true },
    });
    if (!event) throw new Error("Preview context unavailable");
  }
  await requireClubCommunicationSend(actor);
  await requireClubCommunicationEngagementDetail(actor);
  if (context.kind === "ORG_UNIT") {
    const unit = await prisma.orgUnit.findFirst({
      where: { tenantId: actor.tenantId, id: context.orgUnitId },
      select: { id: true },
    });
    if (!unit) throw new Error("Preview context unavailable");
  }
  if (context.kind === "SPONSOR") {
    const sponsor = await prisma.sponsorOrganisation.findFirst({
      where: { tenantId: actor.tenantId, id: context.sponsorId },
      select: { id: true },
    });
    if (!sponsor) throw new Error("Preview context unavailable");
  }
}

function personalisationPreviewCategory(context: CommunicationContextRef, kind: string | null) {
  if (context.kind === "SPONSOR" || kind === "CAMPAIGN") return "SPONSOR_COMMERCIAL";
  if (context.kind === "TEAM" || context.kind === "EVENT") return "TEAM_OPERATIONAL";
  if (context.kind === "DIRECT" || kind === "MESSAGE") return "CLUB_OPERATIONAL";
  return "CLUB_INFORMATION";
}
