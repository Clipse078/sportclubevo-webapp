import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { listClubCommunications, createClubCommunicationDraft } from "@/lib/communication/club/club-communication-service";
import {
  requireClubCommunicationSend,
  requireClubCommunicationView,
} from "@/lib/communication/club/club-communication-authorization";
import { TeamCommunicationForbiddenError, TeamCommunicationValidationError } from "@/lib/communication/team/team-communication-errors";
import { isPublicationPurpose } from "@/lib/communication/preferences/publication-purpose";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const tenant = await getActiveTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  try {
    const authz = await requireClubCommunicationView({
      tenantId: tenant.id,
      tenantKey: tenant.key,
      userId: session.user.id,
    });
    const url = new URL(request.url);
    const items = await listClubCommunications({
      tenantId: tenant.id,
      viewerUserId: session.user.id,
      viewerCanSend: authz.canSend,
      limit: Number(url.searchParams.get("limit") ?? "50"),
      status: url.searchParams.get("status") ?? undefined,
      kind: url.searchParams.get("kind") ?? undefined,
      search: url.searchParams.get("q") ?? undefined,
    });
    return NextResponse.json({ items });
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    throw error;
  }
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const tenant = await getActiveTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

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
    kind?: string;
    subject?: string | null;
    bodyText?: string;
    purpose?: unknown;
    emailSenderIdentityId?: unknown;
    audienceSpec?: CommunicationAudienceSpec;
    acknowledgementRequired?: boolean;
  } | null;
  if (!body?.audienceSpec || (body.purpose !== undefined && !isPublicationPurpose(body.purpose))) {
    return NextResponse.json({ error: "Bitte Zweck und Zielgruppe prüfen." }, { status: 400 });
  }

  const senderId = body.emailSenderIdentityId;
  if (senderId !== undefined && senderId !== null &&
    (typeof senderId !== "string" || senderId.length > 128)) {
    return NextResponse.json({ error: "Bitte den Absender prüfen." }, { status: 400 });
  }

  try {
    const result = await createClubCommunicationDraft({
      purpose: body.purpose,
      emailSenderIdentityId: senderId,
      tenantId: tenant.id,
      senderUserId: session.user.id,
      kind: body.kind,
      subject: body.subject,
      bodyText: body.bodyText ?? "",
      audienceSpec: body.audienceSpec,
      acknowledgementRequired: body.acknowledgementRequired,
    });

    return NextResponse.json(result, { status: 201 });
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
