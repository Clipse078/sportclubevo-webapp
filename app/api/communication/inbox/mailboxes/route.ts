import type { NextResponse } from "next/server";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { INBOX_SETTINGS_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import { listCommunicationCenterMailboxes } from "@/lib/communication/inbox/mailbox-service";
import { getRequestCommunicationWorkspaceAccess } from "@/lib/communication/request-workspace-access";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const session = await requireAnyPermission(INBOX_SETTINGS_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant || !session?.user?.id) {
    return privateInboxJson({ error: "Nicht autorisiert." }, 401);
  }
  const access = await getRequestCommunicationWorkspaceAccess(session.user.id, tenant.id, tenant.key);
  if (!access?.mailboxSettings) {
    return privateInboxJson({ error: "Nicht autorisiert." }, 403);
  }
  const mailboxes = await listCommunicationCenterMailboxes(tenant.id);
  // This retired connector's settings only need a connection overview.
  // Never serialize server/username details or credential/provider errors.
  return privateInboxJson({ mailboxes: mailboxes.map(mailbox => ({
    id: mailbox.id, displayName: mailbox.displayName, emailAddress: mailbox.emailAddress,
    status: mailbox.status, hasCredential: mailbox.hasCredential,
    lastSyncSuccessAt: mailbox.lastSyncSuccessAt,
    lastSyncErrorMessage: mailbox.lastSyncErrorMessage ? "Der letzte Postfachabruf war nicht erfolgreich." : null,
  })) });
}

// Legacy endpoint kept so stale clients receive an explicit explanation instead
// of silently connecting a personal or shared external mailbox. Existing
// inbound connectors and history are not mutated.
export async function POST(): Promise<NextResponse> {
  const session = await requireAnyPermission(INBOX_SETTINGS_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant || !session?.user?.id) {
    return privateInboxJson({ error: "Nicht autorisiert." }, 401);
  }
  const access = await getRequestCommunicationWorkspaceAccess(session.user.id, tenant.id, tenant.key);
  if (!access?.mailboxSettings) return privateInboxJson({ error: "Nicht autorisiert." }, 403);
  return privateInboxJson({
    code: "MAILBOX_LINKING_RETIRED",
    error: "Neue Postfachverbindungen werden nicht mehr unterstützt. Nachrichten werden direkt in SCE erfasst.",
  }, 410);
}
