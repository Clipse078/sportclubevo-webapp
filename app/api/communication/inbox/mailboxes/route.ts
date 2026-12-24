import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { INBOX_SETTINGS_PERMISSIONS, INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import {
  listCommunicationCenterMailboxes,
} from "@/lib/communication/inbox/mailbox-service";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  await requireAnyPermission(INBOX_VIEW_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant nicht gefunden." }, { status: 404 });
  }
  const mailboxes = await listCommunicationCenterMailboxes(tenant.id);
  return NextResponse.json({ mailboxes });
}

// Legacy endpoint kept so stale clients receive an explicit explanation instead
// of silently connecting a personal or shared external mailbox. Existing
// inbound connectors and history are not mutated.
export async function POST(): Promise<NextResponse> {
  await requireAnyPermission(INBOX_SETTINGS_PERMISSIONS);
  const tenant = await getActiveTenant();
  const session = await auth();
  if (!tenant || !session?.user?.id) {
    return NextResponse.json({ error: "Nicht autorisiert." }, { status: 401 });
  }
  return NextResponse.json({
    code: "MAILBOX_LINKING_RETIRED",
    error: "Neue Postfachverbindungen werden nicht mehr unterstützt. Nachrichten werden direkt in SCE erfasst.",
  }, { status: 410 });
}
