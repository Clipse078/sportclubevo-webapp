import type { NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import type { NextRequest } from "next/server";
import { requireInboxTenantRoute } from "@/lib/communication/inbox/tenant-route-access";
import {
  INBOX_MANAGE_PERMISSIONS,
  INBOX_VIEW_PERMISSIONS,
} from "@/lib/communication/inbox/route-access";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";
import {
  bulkApplyCommunicationCenterOrganizationAction,
  type InboxBulkOrganizationAction,
} from "@/lib/communication/inbox/mailbox-organization-service";
import {
  bulkApplyCommunicationCenterUserStateAction,
  type InboxBulkUserStateAction,
} from "@/lib/communication/inbox/user-conversation-state-service";

export const dynamic = "force-dynamic";

const ORGANIZATION_ACTIONS = new Set<InboxBulkOrganizationAction>([
  "ARCHIVE",
  "RESTORE_TO_INBOX",
  "TRASH",
  "RESTORE_FROM_TRASH",
]);

const USER_STATE_ACTIONS = new Set<InboxBulkUserStateAction>([
  "MARK_READ",
  "MARK_UNREAD",
  "STAR",
  "UNSTAR",
]);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const access = await requireInboxTenantRoute(INBOX_VIEW_PERMISSIONS);
  if (!access.ok) return access.response;
  const { tenant, userId, tenantPermissions } = access;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return privateInboxJson({ error: "Ungültiger JSON-Body." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return privateInboxJson({ error: "Ungültige Anfrage." }, 400);
  }
  const { conversationIds, action } = body as {
    conversationIds?: unknown;
    action?: unknown;
  };

  if (
    !Array.isArray(conversationIds) ||
    conversationIds.some((id) => typeof id !== "string" || !id.trim())
  ) {
    return privateInboxJson(
      { error: "conversationIds muss ein Array von Konversations-IDs sein." },
      400,
    );
  }

  if (typeof action !== "string") {
    return privateInboxJson({ error: "action ist erforderlich." }, 400);
  }

  try {
    if (ORGANIZATION_ACTIONS.has(action as InboxBulkOrganizationAction)) {
      if (!INBOX_MANAGE_PERMISSIONS.some(key => tenantPermissions.includes(key))) {
        return privateInboxJson({ error: "Nicht autorisiert." }, 403);
      }
      const result = await bulkApplyCommunicationCenterOrganizationAction({
        tenantId: tenant.id,
        actorUserId: userId,
        conversationIds,
        action: action as InboxBulkOrganizationAction,
      });
      return privateInboxJson(result);
    }

    if (USER_STATE_ACTIONS.has(action as InboxBulkUserStateAction)) {
      const result = await bulkApplyCommunicationCenterUserStateAction({
        tenantId: tenant.id,
        userId,
        conversationIds,
        action: action as InboxBulkUserStateAction,
      });
      return privateInboxJson(result);
    }

    return privateInboxJson({ error: "Unbekannte Aktion." }, 400);
  } catch (error) {
    if (error instanceof CommunicationCenterError) {
      const status =
        error.code === "FORBIDDEN"
          ? 403
          : error.code === "BULK_LIMIT" || error.code === "INVALID_INPUT"
            ? 400
            : 404;
      return privateInboxJson({ error: error.message, code: error.code }, status);
    }
    throw error;
  }
}
