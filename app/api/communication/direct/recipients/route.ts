import type { NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { getRequestCommunicationWorkspaceAccess } from "@/lib/communication/request-workspace-access";
import type { NextRequest } from "next/server";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS } from "@/lib/communication/direct/route-access";
import { searchDirectMessageRecipients } from "@/lib/communication/direct/direct-recipient-search";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await requireAnyPermission(DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS);
  const tenant = await getActiveTenant();
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  if (!tenant || !userId) {
    return privateInboxJson({ error: "Nicht autorisiert." }, 401);
  }

  const workspace = await getRequestCommunicationWorkspaceAccess(userId, tenant.id, tenant.key);
  if (workspace?.directMessageScope !== "CLUB" && workspace?.directMessageScope !== "SCOPED") {
    return privateInboxJson({ error: "Nicht autorisiert." }, 403);
  }

  const q = request.nextUrl.searchParams.get("q") ?? "";
  try {
    const recipients = await searchDirectMessageRecipients({
      tenantId: tenant.id,
      senderUserId: userId,
      query: q,
    });
    const current = await getRequestCommunicationWorkspaceAccess(userId, tenant.id, tenant.key);
    if (!current || current.directMessageScope === "NONE" ||
        (workspace.directMessageScope === "CLUB" && current.directMessageScope !== "CLUB") ||
        (current.directMessageScope !== "CLUB" && current.directMessageScope !== "SCOPED")) {
      return privateInboxJson({error:"Nicht autorisiert."},403);
    }
    return privateInboxJson({ recipients });
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) {
      return privateInboxJson({ error: error.message }, 403);
    }
    throw error;
  }
}
