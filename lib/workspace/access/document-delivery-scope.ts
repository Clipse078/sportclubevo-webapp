import type { WorkspaceApiActorResult } from "@/lib/workspace/workspace-api-actor";

type Access = Extract<WorkspaceApiActorResult, { ok: true }>;

/** Check the resolved tenant against the same effective actor used for the ACL.
 * This does not grant document access. Normal authorization and scan policy follow.
 */
export function matchesWorkspaceDeliveryTenant(
  access: Access,
  tenant: { id: string; status: string },
): boolean {
  const { actor, actorUserId, tenantId } = access;
  return tenant.status === "ACTIVE" &&
    Boolean(tenantId.trim() && actorUserId.trim()) &&
    tenant.id === tenantId &&
    actor.identity.tenantId === tenantId &&
    actor.membership.tenantId === tenantId &&
    actor.graph.tenantId === tenantId &&
    actor.identity.userId === actorUserId;
}
