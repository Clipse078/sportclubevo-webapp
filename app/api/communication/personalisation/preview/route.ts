import type { NextRequest } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { resolveLiveDirectMessageScope } from "@/lib/communication/direct/live-direct-scope";
import type { DirectMessageScope } from "@/lib/communication/direct/route-access";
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
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  if (!session?.user || !userId) {
    return privateInboxJson({ error: "Unauthorized" }, 401);
  }
  const tenant = await getActiveTenant();
  if (!tenant || tenant.id !== session.user.activeTenantId) {
    return privateInboxJson({ error: "Tenant fehlt." }, 400);
  }
  const tenantId = tenant.id;
  const actor = { tenantId, tenantKey: tenant.key, userId };

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return privateInboxJson({ error: "Vorschau prüfen." }, 400);
  }
  const subject = typeof body.subject === "string" ? body.subject : null;
  const bodyText = typeof body.bodyText === "string" ? body.bodyText : "";
  if (!bodyText.trim()) {
    return privateInboxJson({ error: "Inhalt fehlt." }, 400);
  }

  const contextRef = body.contextRef as CommunicationContextRef;
  const audience = body.audience as CommunicationAudienceSpec;
  try {
    if (!contextRef || validateCommunicationContextRef(tenantId, contextRef) ||
      !audience || validateCommunicationAudienceSpec(audience)) {
      return privateInboxJson({ error: "Kontext oder Zielgruppe prüfen." }, 400);
    }
  } catch {
    return privateInboxJson({ error: "Kontext oder Zielgruppe prüfen." }, 400);
  }
  const communicationKind = typeof body.communicationKind === "string" ? body.communicationKind : null;
  const purpose: unknown = body.purpose;
  if (purpose !== undefined && (!isPublicationPurpose(purpose) || contextRef.kind !== "ORGANISATION")) {
    return privateInboxJson({ error: "Bitte den Zweck der Nachricht prüfen." }, 400);
  }
  const category = purpose === "CLUB_INFORMATION" ? "CLUB_INFORMATION" : personalisationPreviewCategory(contextRef, communicationKind);

  const subjectPersonId = typeof body.subjectPersonId === "string" ? body.subjectPersonId.trim() : "";
  if (!subjectPersonId) {
    return privateInboxJson({ error: "subjectPersonId erforderlich." }, 400);
  }

  let directScope: DirectMessageScope | null = null;
  // Bind both the context and the specific recipient to current authority.
  // Never return an already-rendered personalisation after access is revoked.
  async function authorizeContext() {
    await requirePreviewContextAccess(actor, contextRef);
    if (contextRef.kind === "DIRECT") {
      const current = await resolveLiveDirectMessageScope(actor);
      if (current === "NONE" || (directScope === "CLUB" && current !== "CLUB")) {
        throw new Error("Preview context unavailable");
      }
      directScope = current;
    }
  }
  const authorizeRecipient = () => assertPersonalisationPreviewRecipientAuthorized({
    tenantId, senderUserId: actor.userId, audience, contextRef, category, subjectPersonId,
  });
  try {
    // Preserve the existing permission check before returning purpose details.
    await authorizeContext();
    const restriction = publicationPurposeBlock(purpose === undefined ? null : { purpose }, audience);
    if (restriction) return privateInboxJson({ error: restriction.message }, 422);
    await authorizeRecipient();
  } catch {
    return privateInboxJson({ error: "Empfängervorschau nicht verfügbar." }, 403);
  }

  const validation = validatePersonalisationTemplate({ subject, bodyText, contextRef });
  const preview = await previewPersonalisationForRecipient({
    tenantId, contextRef, subject, bodyText, subjectPersonId, senderUserId: userId, communicationKind,
  });

  try {
    await authorizeContext();
    await authorizeRecipient();
  } catch {
    return privateInboxJson({ error: "Empfängervorschau nicht verfügbar." }, 403);
  }
  return privateInboxJson({ ...preview, validation });
}

async function requirePreviewContextAccess(
  actor: { tenantId: string; tenantKey: string; userId: string },
  context: CommunicationContextRef,
) {
  if (context.kind === "SYSTEM") throw new Error("Preview context unavailable");
  if (context.kind === "DIRECT") {
    await requireAnyPermission(DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS, actor.tenantId);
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
