import type { NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { requireInboxTenantRoute } from "@/lib/communication/inbox/tenant-route-access";
import { INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import { markCommunicationCenterConversationRead } from "@/lib/communication/inbox/conversation-service";
import { markCommunicationCenterConversationUnread } from "@/lib/communication/inbox/user-conversation-state-service";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ conversationId: string }> };

export async function POST(request: Request, { params }: Params): Promise<NextResponse> {
  const access = await requireInboxTenantRoute(INBOX_VIEW_PERMISSIONS);
  if (!access.ok) return access.response;
  const { tenant, userId: userId } = access;
  const { conversationId } = await params;

  let markAs: "read" | "unread" = "read";
  try {
    const body = (await request.json()) as { markAs?: unknown };
    if (body.markAs === "unread") {
      markAs = "unread";
    }
  } catch {
    // Default: mark read (COMM-UX-03R2 open behavior).
  }

  try {
    if (markAs === "unread") {
      await markCommunicationCenterConversationUnread({
        tenantId: tenant.id,
        conversationId,
        userId,
      });
    } else {
      await markCommunicationCenterConversationRead({
        tenantId: tenant.id,
        conversationId,
        userId,
      });
    }
    return privateInboxJson({ ok: true, markAs });
  } catch (error) {
    if (error instanceof CommunicationCenterError) {
      return privateInboxJson({ error: error.message, code: error.code }, 404);
    }
    throw error;
  }
}
