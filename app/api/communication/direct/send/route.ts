import type { NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { getRequestCommunicationWorkspaceAccess } from "@/lib/communication/request-workspace-access";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getRuntimeEnvironment } from "@/lib/env";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS } from "@/lib/communication/direct/route-access";
import {
  sendDirectMessage,
  type DirectMessageMode,
} from "@/lib/communication/direct/direct-message-service";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import {
  TeamCommunicationForbiddenError,
  TeamCommunicationValidationError,
} from "@/lib/communication/team/team-communication-errors";

export const dynamic = "force-dynamic";

function parseMode(value: unknown): DirectMessageMode {
  if (value === "INFORM" || value === "NUR_INFORMIEREN") return "INFORM";
  return "MESSAGE";
}

export async function POST(request: Request): Promise<NextResponse> {
  const session = await requireAnyPermission(DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS);
  const tenant = await getActiveTenant();
  const userId = session?.user?.id;
  if (!tenant || !userId) {
    return privateInboxJson({ error: "Nicht autorisiert." }, 401);
  }
  if (getRuntimeEnvironment().isAcceptance) {
    return privateInboxJson({ error: "Versand auf STAGE gesperrt." }, 403);
  }

  const workspace = await getRequestCommunicationWorkspaceAccess(userId, tenant.id, tenant.key);
  if (workspace?.directMessageScope !== "CLUB" && workspace?.directMessageScope !== "SCOPED") {
    return privateInboxJson({ error: "Nicht autorisiert." }, 403);
  }

  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return privateInboxJson({ error: "Ungültige Anfrage." }, 400);
  }
  const body = payload as Record<string, unknown>;
  const audienceSpec =
    body.audienceSpec && typeof body.audienceSpec === "object"
      ? (body.audienceSpec as CommunicationAudienceSpec)
      : undefined;
  const recipientPersonIds = Array.isArray(body.recipientPersonIds)
    ? body.recipientPersonIds.map(String)
    : [];
  const channelIntent =
    body.channelIntent && typeof body.channelIntent === "object"
      ? (body.channelIntent as { inApp?: boolean; push?: boolean; email?: boolean })
      : undefined;
  const attachmentIds = Array.isArray(body.attachmentIds)
    ? body.attachmentIds.map(String)
    : [];
  const emailSenderIdentityId =
    typeof body.emailSenderIdentityId === "string" ? body.emailSenderIdentityId.trim() : null;

  try {
    const result = await sendDirectMessage({
      tenantId: tenant.id,
      senderUserId: userId,
      audienceSpec,
      recipientPersonIds: audienceSpec ? undefined : recipientPersonIds,
      subject: body.subject != null ? String(body.subject) : null,
      bodyText: String(body.bodyText ?? ""),
      mode: parseMode(body.mode),
      channelIntent,
      includePersonalSignature:
        body.includePersonalSignature === true
          ? true
          : body.includePersonalSignature === false
            ? false
            : undefined,
      attachmentIds,
      emailSenderIdentityId: emailSenderIdentityId || undefined,
    });
    return privateInboxJson(result);
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) {
      return privateInboxJson({ error: error.message }, 403);
    }
    if (error instanceof TeamCommunicationValidationError) {
      return privateInboxJson({ error: error.message }, 400);
    }
    throw error;
  }
}
