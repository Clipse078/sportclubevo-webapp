import { PERMISSIONS } from "@/lib/permissions/permissions";
import { matchesWorkspaceDeliveryTenant } from "./document-delivery-scope";
import { requireWorkspaceApiActor, type WorkspaceApiActorResult } from "@/lib/workspace/workspace-api-actor";
import { assertWorkspaceDocumentReadWithOptionalBreakGlass } from "@/lib/workspace/governance/workspace-governance-read-authorization";
import { WorkspaceAuthorizationError } from "./workspace-authorization";

export function cancelWorkspaceContentStream(stream: ReadableStream<Uint8Array>) {
  void stream.cancel().catch(() => {});
}

/** A storage provider may be slow: check the live RBAC, membership, actor graph
 * and document ACL again before disclosing any bytes, not using request-cached
 * roles. Break-glass still follows its same scoped, audited path. */
export async function revalidateWorkspaceContentDelivery(
  initial: Extract<WorkspaceApiActorResult, {ok:true}>,
  tenant: {id:string;status:string},
  documentId: string,
  operation: "PREVIEW" | "DOWNLOAD",
  normalOnly=false,
): Promise<boolean> {
  const fresh = await requireWorkspaceApiActor(PERMISSIONS.WORKSPACE_VIEW, {fresh:true});
  if (!fresh.ok || !matchesWorkspaceDeliveryTenant(fresh,tenant) ||
      fresh.actorUserId !== initial.actorUserId ||
      fresh.session.user?.id !== initial.session.user?.id ||
      fresh.session.user?.activeMembershipId !== initial.session.user?.activeMembershipId) return false;
  try {
    await assertWorkspaceDocumentReadWithOptionalBreakGlass({actor:fresh.actor,documentId,operation,breakGlass:normalOnly?"disallowed":"allowed"});
    return true;
  } catch(error) {
    if (error instanceof WorkspaceAuthorizationError) return false;
    throw error;
  }
}
