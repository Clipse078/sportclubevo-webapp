import "server-only";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { INBOX_VIEW_PERMISSIONS, INBOX_MANAGE_PERMISSIONS, INBOX_REPLY_PERMISSIONS } from "./authorization";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getRequestCommunicationWorkspaceAccess } from "@/lib/communication/request-workspace-access";
import { privateInboxJson } from "./private-response";

/** A platform route key alone must never authorize a shared tenant inbox.
 * Reuse the page's exact active-membership snapshot, then enforce the
 * requested operation's existing tenant permission. Record-level visibility
 * (tenant + participant for SCE) is still enforced by the service. */
export async function requireInboxTenantRoute(operation: "VIEW" | "MANAGE" | "REPLY") {
  const permissions = operation === "VIEW" ? INBOX_VIEW_PERMISSIONS :
    operation === "MANAGE" ? INBOX_MANAGE_PERMISSIONS : INBOX_REPLY_PERMISSIONS;
  const session = await requireAnyPermission(permissions);
  const tenant = await getActiveTenant();
  const userId = session?.user?.id;
  if (!tenant || !userId) {
    return { ok: false as const, response: privateInboxJson({ error: "Nicht autorisiert." }, 401) };
  }
  const workspace = await getRequestCommunicationWorkspaceAccess(userId, tenant.id, tenant.key);
  const capabilities = workspace?.inboxOperations;
  const operationAllowed = operation === "VIEW" ? capabilities?.canView :
    operation === "MANAGE" ? capabilities?.canManage : capabilities?.canReply;
  if (!workspace?.access.inbox || operationAllowed !== true) {
    return { ok: false as const, response: privateInboxJson({ error: "Nicht autorisiert." }, 403) };
  }
  return { ok: true as const, tenant, userId, inboxOperations: workspace.inboxOperations };
}
