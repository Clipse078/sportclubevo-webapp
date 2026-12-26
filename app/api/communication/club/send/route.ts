import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { sendClubFormalCommunication } from "@/lib/communication/club/club-formal-communication-service";
import { requireClubCommunicationSend } from "@/lib/communication/club/club-communication-authorization";
import { TeamCommunicationForbiddenError, TeamCommunicationValidationError } from "@/lib/communication/team/team-communication-errors";
import { isPublicationPurpose } from "@/lib/communication/preferences/publication-purpose";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";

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
    audienceSpec?: CommunicationAudienceSpec;
    acknowledgementRequired?: boolean;
    attachmentIds?: string[];
    includePersonalSignature?: boolean;
    emailSenderIdentityId?: string | null;
  } | null;
  if (!body?.audienceSpec || (body.purpose !== undefined && !isPublicationPurpose(body.purpose))) {
    return NextResponse.json({ error: "Bitte Zweck und Zielgruppe prüfen." }, { status: 400 });
  }

  try {
    const result = await sendClubFormalCommunication({
      purpose: body.purpose,
      tenantId: tenant.id,
      senderUserId: session.user.id,
      kind: body.kind ?? "MESSAGE",
      subject: body.subject,
      bodyText: body.bodyText ?? "",
      audienceSpec: body.audienceSpec,
      acknowledgementRequired: body.acknowledgementRequired,
      attachmentIds: body.attachmentIds,
      emailSenderIdentityId:
        typeof body.emailSenderIdentityId === "string" ? body.emailSenderIdentityId.trim() : null,
      includePersonalSignature:
        body.includePersonalSignature === true
          ? true
          : body.includePersonalSignature === false
            ? false
            : undefined,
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
