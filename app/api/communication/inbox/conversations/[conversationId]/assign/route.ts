import type { NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { requireInboxTenantRoute } from "@/lib/communication/inbox/tenant-route-access";
import { INBOX_MANAGE_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { assignCommunicationCenterConversation } from "@/lib/communication/inbox/conversation-service";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ conversationId: string }> };

export async function POST(request: Request, { params }: Params): Promise<NextResponse> {
  const access = await requireInboxTenantRoute(INBOX_MANAGE_PERMISSIONS);
  if (!access.ok) return access.response;
  const { tenant, userId: actorUserId } = access;
  const { conversationId } = await params;
  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return privateInboxJson({ error: "Ungültige Anfrage." }, 400);
  }
  const body = payload as Record<string, unknown>;
  if (body.assignedToUserId != null && (typeof body.assignedToUserId !== "string" || !body.assignedToUserId.trim())) {
    return privateInboxJson({ error: "Ungültige Zuweisung." }, 400);
  }
  const assignedToUserId = body.assignedToUserId ?? null;
  try {
    await assignCommunicationCenterConversation({
      tenantId: tenant.id,
      conversationId,
      actorUserId,
      assignedToUserId,
    });
    return privateInboxJson({ ok: true });
  } catch (error) {
    if (error instanceof CommunicationCenterError) {
      const status = error.code === "FORBIDDEN" ? 403 : 404;
      return privateInboxJson({ error: error.message, code: error.code }, status);
    }
    throw error;
  }
}
