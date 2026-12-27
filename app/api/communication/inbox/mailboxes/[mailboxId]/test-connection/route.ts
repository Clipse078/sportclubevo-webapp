import type { NextResponse } from "next/server";
import { getRuntimeEnvironment } from "@/lib/env";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { INBOX_SETTINGS_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import { testCommunicationCenterMailboxConnection } from "@/lib/communication/inbox/mailbox-service";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";
import { getRequestCommunicationWorkspaceAccess } from "@/lib/communication/request-workspace-access";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ mailboxId: string }> };

export async function POST(_request: Request, { params }: Params): Promise<NextResponse> {
  const session = await requireAnyPermission(INBOX_SETTINGS_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant || !session?.user?.id) return privateInboxJson({ error: "Nicht autorisiert." }, 401);
  const access = await getRequestCommunicationWorkspaceAccess(session.user.id, tenant.id, tenant.key);
  if (!access?.mailboxSettings) return privateInboxJson({ error: "Nicht autorisiert." }, 403);
  if (getRuntimeEnvironment().isAcceptance) {
    return privateInboxJson({ error: "Verbindungstest auf STAGE gesperrt.", code: "OUTBOUND_DISABLED" }, 403);
  }
  const { mailboxId } = await params;
  try {
    const result = await testCommunicationCenterMailboxConnection({ tenantId: tenant.id, mailboxId });
    return privateInboxJson(result.ok ? result : {
      ok: false, code: "CONNECTION_FAILED", message: "Die Verbindung konnte nicht geprüft werden.",
    });
  } catch (error) {
    if (error instanceof CommunicationCenterError) {
      return privateInboxJson({ error: "Postfach nicht verfügbar.", code: "NOT_FOUND" }, 404);
    }
    throw error;
  }
}
