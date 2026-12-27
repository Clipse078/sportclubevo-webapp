import type { NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { requireInboxTenantRoute } from "@/lib/communication/inbox/tenant-route-access";
import { INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import { setCommunicationCenterConversationStarred } from "@/lib/communication/inbox/user-conversation-state-service";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ conversationId: string }> };

export async function POST(request: Request, { params }: Params): Promise<NextResponse> {
  const access = await requireInboxTenantRoute(INBOX_VIEW_PERMISSIONS);
  if (!access.ok) return access.response;
  const { tenant, userId: userId } = access;

  let starred = true;
  try {
    const body = (await request.json()) as { starred?: unknown };
    if (typeof body.starred === "boolean") {
      starred = body.starred;
    }
  } catch {
    // Default starred=true when body omitted.
  }

  const { conversationId } = await params;
  try {
    await setCommunicationCenterConversationStarred({
      tenantId: tenant.id,
      conversationId,
      userId,
      starred,
    });
    return privateInboxJson({ ok: true, starred });
  } catch (error) {
    if (error instanceof CommunicationCenterError) {
      return privateInboxJson({ error: error.message, code: error.code }, 404);
    }
    throw error;
  }
}
