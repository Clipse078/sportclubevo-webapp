import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { createTemplateFromCommunication } from "@/lib/communication/templates/platform-template-service";
import { requireClubCommunicationSend } from "@/lib/communication/club/club-communication-authorization";
import { requirePlatformTemplateManage } from "@/lib/communication/templates/platform-template-authorization";
import {
  TeamCommunicationForbiddenError,
  TeamCommunicationNotFoundError,
  TeamCommunicationValidationError,
} from "@/lib/communication/team/team-communication-errors";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.isImpersonating || (session.user.effectiveUserId && session.user.effectiveUserId !== session.user.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const tenant = await getActiveTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  try {
    await requirePlatformTemplateManage({
      tenantId: tenant.id,
      tenantKey: tenant.key,
      userId: session.user.id,
    });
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

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !("communicationId" in body) ||
      typeof body.communicationId !== "string" || !body.communicationId.trim() ||
      !("name" in body) || typeof body.name !== "string" || !body.name.trim()) {
    return NextResponse.json({ error: "Bitte einen Entwurf und Namen auswählen." }, { status: 400 });
  }
  try {
    const created = await createTemplateFromCommunication({
      tenantId: tenant.id,
      communicationId: body.communicationId,
      actorUserId: session.user.id,
      name: body.name,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (error instanceof TeamCommunicationValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof TeamCommunicationNotFoundError) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    throw error;
  }
}
