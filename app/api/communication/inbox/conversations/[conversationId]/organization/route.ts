import type { NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { requireInboxTenantRoute } from "@/lib/communication/inbox/tenant-route-access";
import { INBOX_MANAGE_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";
import {
  archiveCommunicationCenterConversation,
  restoreCommunicationCenterConversationFromTrash,
  restoreCommunicationCenterConversationToInbox,
  trashCommunicationCenterConversation,
} from "@/lib/communication/inbox/mailbox-organization-service";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ conversationId: string }> };
type OrganizationAction = "ARCHIVE" | "RESTORE_TO_INBOX" | "TRASH" | "RESTORE_FROM_TRASH";

export async function POST(request: Request, { params }: Params): Promise<NextResponse> {
  const access = await requireInboxTenantRoute(INBOX_MANAGE_PERMISSIONS);
  if (!access.ok) return access.response;
  const { tenant, userId: userId } = access;

  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return privateInboxJson({ error: "Ungültige Anfrage." }, 400);
  }
  const body = payload as { action?: OrganizationAction };
  const { conversationId } = await params;

  try {
    switch (body.action) {
      case "ARCHIVE":
        await archiveCommunicationCenterConversation({
          tenantId: tenant.id,
          conversationId,
          actorUserId: userId,
        });
        break;
      case "RESTORE_TO_INBOX":
        await restoreCommunicationCenterConversationToInbox({
          tenantId: tenant.id,
          conversationId,
          actorUserId: userId,
        });
        break;
      case "TRASH":
        await trashCommunicationCenterConversation({
          tenantId: tenant.id,
          conversationId,
          actorUserId: userId,
        });
        break;
      case "RESTORE_FROM_TRASH":
        await restoreCommunicationCenterConversationFromTrash({
          tenantId: tenant.id,
          conversationId,
          actorUserId: userId,
        });
        break;
      default:
        return privateInboxJson({ error: "Unbekannte Aktion." }, 400);
    }
    return privateInboxJson({ ok: true });
  } catch (error) {
    if (error instanceof CommunicationCenterError) {
      const status = error.code === "INVALID_STATE" ? 409 : 404;
      return privateInboxJson({ error: error.message, code: error.code }, status);
    }
    throw error;
  }
}
