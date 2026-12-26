import type { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { INBOX_REPLY_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import {
  getCommunicationCenterReplyAttemptStatus,
  replyToCommunicationCenterConversation,
} from "@/lib/communication/inbox/reply-service";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ conversationId: string }> };

export async function POST(request: Request, { params }: Params): Promise<NextResponse> {
  await requireAnyPermission(INBOX_REPLY_PERMISSIONS);
  const tenant = await getActiveTenant();
  const session = await auth();
  const actorUserId = session?.user?.id;
  if (!tenant || !actorUserId) {
    return privateInboxJson({ error: "Nicht autorisiert." }, 401);
  }
  const { conversationId } = await params;
  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return privateInboxJson({ error: "Ungültige Anfrage." }, 400);
  }
  const body = payload as Record<string, unknown>;
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
  if (!idempotencyKey || idempotencyKey.length > 256) {
    return privateInboxJson({ error: "Antwortschlüssel erforderlich." }, 400);
  }
  if (body.operation === "STATUS") {
    const result = await getCommunicationCenterReplyAttemptStatus({
      tenantId: tenant.id, conversationId, actorUserId, idempotencyKey,
    });
    return privateInboxJson(result);
  }
  if (body.operation !== undefined) {
    return privateInboxJson({ error: "Ungültige Aktion." }, 400);
  }
  const expectedInboundMessageId = body.expectedInboundMessageId;
  if (expectedInboundMessageId !== undefined &&
      (typeof expectedInboundMessageId !== "string" || !expectedInboundMessageId.trim() ||
        expectedInboundMessageId.length > 200)) {
    return privateInboxJson({ error: "Ungültige Bezugsnachricht." }, 400);
  }
  if (body.bodyText !== undefined && typeof body.bodyText !== "string") {
    return privateInboxJson({ error: "Ungültiger Nachrichtentext." }, 400);
  }
  try {
    const result = await replyToCommunicationCenterConversation({
      tenantId: tenant.id,
      conversationId,
      actorUserId,
      bodyText: body.bodyText ?? "",
      idempotencyKey,
      expectedInboundMessageId,
      includePersonalSignature:
        body.includePersonalSignature === true
          ? true
          : body.includePersonalSignature === false
            ? false
            : undefined,
      attachmentIds: Array.isArray(body.attachmentIds)
        ? body.attachmentIds.map(String)
        : [],
    });
    return privateInboxJson(result);
  } catch (error) {
    if (error instanceof CommunicationCenterError) {
      const status =
        ["FORBIDDEN", "REPLIES_DISABLED", "OUTBOUND_DISABLED"].includes(error.code) ? 403 : 400;
      return privateInboxJson({ error: error.message, code: error.code }, status);
    }
    throw error;
  }
}
