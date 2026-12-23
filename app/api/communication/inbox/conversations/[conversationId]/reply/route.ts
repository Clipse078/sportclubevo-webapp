import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { INBOX_REPLY_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import {
  getCommunicationCenterReplyAttemptStatus,
  replyToCommunicationCenterConversation,
} from "@/lib/communication/inbox/reply-service";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ conversationId: string }> };

export async function POST(request: Request, { params }: Params): Promise<NextResponse> {
  await requireAnyPermission(INBOX_REPLY_PERMISSIONS);
  const tenant = await getActiveTenant();
  const session = await auth();
  const actorUserId = session?.user?.id;
  if (!tenant || !actorUserId) {
    return NextResponse.json({ error: "Nicht autorisiert." }, { status: 401 });
  }
  const { conversationId } = await params;
  const body = (await request.json()) as Record<string, unknown>;
  const idempotencyKey = String(body.idempotencyKey ?? "").trim();
  if (!idempotencyKey || idempotencyKey.length > 256) {
    return NextResponse.json({ error: "Idempotency key erforderlich." }, { status: 400 });
  }
  if (body.operation === "STATUS") {
    const result = await getCommunicationCenterReplyAttemptStatus({
      tenantId: tenant.id, conversationId, actorUserId, idempotencyKey,
    });
    return NextResponse.json(result);
  }
  if (body.operation !== undefined) {
    return NextResponse.json({ error: "Ungültige Aktion." }, { status: 400 });
  }
  const expectedInboundMessageId = body.expectedInboundMessageId;
  if (expectedInboundMessageId !== undefined &&
      (typeof expectedInboundMessageId !== "string" || !expectedInboundMessageId.trim() ||
        expectedInboundMessageId.length > 200)) {
    return NextResponse.json({ error: "Ungültige Bezugsnachricht." }, { status: 400 });
  }
  try {
    const result = await replyToCommunicationCenterConversation({
      tenantId: tenant.id,
      conversationId,
      actorUserId,
      bodyText: String(body.bodyText ?? ""),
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
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof CommunicationCenterError) {
      const status =
        error.code === "FORBIDDEN" || error.code === "REPLIES_DISABLED" ? 403 : 400;
      return NextResponse.json({ error: error.message, code: error.code }, { status });
    }
    throw error;
  }
}
