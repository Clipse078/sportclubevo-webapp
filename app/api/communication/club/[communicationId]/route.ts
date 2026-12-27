import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import {
  getClubCommunicationById,
  updateClubCommunicationDraft,
} from "@/lib/communication/club/club-communication-service";
import {
  requireClubCommunicationSend,
  requireClubCommunicationView,
} from "@/lib/communication/club/club-communication-authorization";
import { TeamCommunicationForbiddenError, TeamCommunicationValidationError } from "@/lib/communication/team/team-communication-errors";
import { isPublicationPurpose } from "@/lib/communication/preferences/publication-purpose";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";

type RouteContext = { params: Promise<{ communicationId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const tenant = await getActiveTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }
  const { communicationId } = await context.params;

  try {
    const authz = await requireClubCommunicationView({
      tenantId: tenant.id,
      tenantKey: tenant.key,
      userId: session.user.id,
    });
    const item = await getClubCommunicationById({
      tenantId: tenant.id,
      communicationId,
      viewerUserId: session.user.id,
      viewerCanSend: authz.canSend,
    });
    if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ item });
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    throw error;
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const tenant = await getActiveTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }
  const { communicationId } = await context.params;

  try {
    await requireClubCommunicationSend({
      tenantId: tenant.id,
      tenantKey: tenant.key,
      userId: session.user.id,
    });
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    throw error;
  }

  const body = (await request.json().catch(() => null)) as {
    bodyText?: string;
    purpose?: unknown;
    emailSenderIdentityId?: unknown;
    subject?: string | null;
    audienceSpec?: CommunicationAudienceSpec;
    acknowledgementRequired?: boolean;
    attachmentIds?: string[];
  } | null;
  if (!body || (body.purpose !== undefined && (!isPublicationPurpose(body.purpose) || !body.audienceSpec))) {
    return NextResponse.json({ error: "Bitte Zweck und Zielgruppe prüfen." }, { status: 400 });
  }

  const senderId = body.emailSenderIdentityId;
  if (senderId !== undefined && senderId !== null &&
    (typeof senderId !== "string" || senderId.length > 128)) {
    return NextResponse.json({ error: "Bitte den Absender prüfen." }, { status: 400 });
  }

  try {
    const result = await updateClubCommunicationDraft({
      purpose: body.purpose,
      emailSenderIdentityId: senderId,
      tenantId: tenant.id,
      communicationId,
      actorUserId: session.user.id,
      bodyText: body.bodyText,
      subject: body.subject,
      audienceSpec: body.audienceSpec,
      acknowledgementRequired: body.acknowledgementRequired,
      attachmentIds: body.attachmentIds,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof TeamCommunicationValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof TeamCommunicationForbiddenError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    throw error;
  }
}
