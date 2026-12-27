import type { NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { CommunicationCenterConversationStatus } from "@prisma/client";
import { requireInboxTenantRoute } from "@/lib/communication/inbox/tenant-route-access";
import { setCommunicationCenterConversationStatus } from "@/lib/communication/inbox/conversation-service";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ conversationId: string }> };

export async function POST(request: Request, { params }: Params): Promise<NextResponse> {
  const access = await requireInboxTenantRoute("MANAGE");
  if (!access.ok) return access.response;
  const { tenant, userId: actorUserId } = access;
  const { conversationId } = await params;
  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return privateInboxJson({ error: "Ungültige Anfrage." }, 400);
  }
  const body = payload as Record<string, unknown>;
  const status = body.status as CommunicationCenterConversationStatus;
  if (
    status !== CommunicationCenterConversationStatus.OPEN &&
    status !== CommunicationCenterConversationStatus.RESOLVED
  ) {
    return privateInboxJson({ error: "Ungültiger Status." }, 400);
  }
  try {
    await setCommunicationCenterConversationStatus({
      tenantId: tenant.id,
      conversationId,
      actorUserId,
      status,
    });
    return privateInboxJson({ ok: true });
  } catch (error) {
    if (error instanceof CommunicationCenterError) {
      return privateInboxJson({ error: error.message, code: error.code }, error.code === "FORBIDDEN" ? 403 : error.code === "CONFLICT" || error.code === "INVALID_STATE" ? 409 : 404);
    }
    return privateInboxJson({ error: "Die Änderung konnte nicht gespeichert werden." }, 500);
  }
}
