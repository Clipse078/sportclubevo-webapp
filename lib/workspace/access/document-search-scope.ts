import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { ApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { isTenantClubAdmin } from "@/lib/roles/is-tenant-club-admin";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { loadWorkspaceResourceGraph, type WorkspaceResourceGraph } from "./resource-graph";
import { canWorkspaceView, createWorkspaceActorContext, hasWorkspaceTenantViewCapability, type WorkspaceActorContext } from "./workspace-authorization";

/** Only PERSON and ORGANISATION grants can be evaluated without dynamic
 * membership. Unknown or future grant kinds deliberately take the full path.
 * Inspect ancestor folder grants as well as document grants. */
function needsDynamicMembership(graph: WorkspaceResourceGraph): boolean {
  for (const grantsByResource of [graph.folderGrants, graph.documentGrants]) {
    for (const grants of grantsByResource.values()) {
      for (const grant of grants) {
        if (grant.subjectType !== "PERSON" && grant.subjectType !== "ORGANISATION") return true;
      }
    }
  }
  return false;
}

/**
 * Read-only document search scope. It never returns a partially hydrated actor
 * to a caller that might use it for editing, downloading or another ACL graph.
 * The supplied tenant key was resolved by the search route from the active
 * tenant; the canonical admin check still verifies it with live membership.
 */
async function resolveWorkspaceSearchActor(
  access: ApiTenantPermissionContext,
  tenantKey: string,
  foldersOnly = false,
): Promise<WorkspaceActorContext | null> {
  const { tenantId, actorUserId, permissionKeys } = access;
  if (!tenantId || !actorUserId || !hasWorkspaceTenantViewCapability(permissionKeys)) return null;
  const graph = await loadWorkspaceResourceGraph(tenantId);
  if (graph.tenantId !== tenantId) return null;
  if (foldersOnly) {
    // Exclude trashed nodes in this search-only graph, including ancestors.
    const active = await prisma.workspaceFolder.findMany({ where: { tenantId, archivedAt: null, trashedAt: null }, select: { id: true } });
    const ids = new Set(active.map(row => row.id));
    for (const id of graph.folders.keys()) if (!ids.has(id)) graph.folders.delete(id);
  }

  // Validate the live account and its single canonical person relation after
  // reading the ACL graph. No email/name inference or inactive/foreign person.
  const account = await prisma.user.findFirst({
    where: {
      id: actorUserId, isActive: true,
      tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } },
    },
    select: { person: { select: { id: true, tenantId: true, isActive: true } } },
  });
  if (!account) return null;
  const personId = account.person?.tenantId === tenantId && account.person.isActive ? account.person.id : null;

  let actor: WorkspaceActorContext;
  if (needsDynamicMembership(graph)) {
    // Existing canonical membership, season, placement, person recheck and
    // Club Admin policy. Reuse only this request's graph, not cached grants.
    actor = await createWorkspaceActorContext({ tenantId, userId: actorUserId, personId, permissionKeys, graph });
  } else {
    // No dynamic audience can consume org/team/function membership in this
    // exact graph. The fresh API role assignment list is only a negative
    // prefilter: presence of the key never proves admin authority. A possible
    // canonical admin always receives the original live predicate.
    const possibleAdmin = !!tenantKey.trim() && access.roleKeys.includes(getTenantClubAdminRoleKey(tenantKey));
    actor = {
      identity: { tenantId, userId: actorUserId, personId },
      membership: { tenantId, personId, orgUnitIds: new Set(), teamIds: new Set(), roleAssignments: [] },
      permissionKeys, graph,
      isCanonicalTenantClubAdmin: possibleAdmin && await isTenantClubAdmin(actorUserId, tenantId, tenantKey),
    };
  }

  return actor;
}

export async function resolveWorkspaceDocumentSearchIds(access: ApiTenantPermissionContext, tenantKey: string): Promise<readonly string[]> {
  const actor = await resolveWorkspaceSearchActor(access, tenantKey);
  if (!actor) return [];
  const graph = actor.graph;
  // Evaluate only document chains; do not compute independent folder list
  // permissions or construct unused list-query predicates.
  const documentIds: string[] = [];
  for (const documentId of graph.documents.keys()) {
    if (canWorkspaceView(actor, { resourceType: "DOCUMENT", documentId })) documentIds.push(documentId);
  }
  return documentIds;
}

/** Explicit folder discovery only. No partially hydrated actor leaves this module. */
export async function resolveWorkspaceFolderSearchIds(access: ApiTenantPermissionContext, tenantKey: string): Promise<readonly string[]> {
  const actor = await resolveWorkspaceSearchActor(access, tenantKey, true);
  if (!actor) return [];
  return [...actor.graph.folders.keys()].filter(folderId => canWorkspaceView(actor, { resourceType: "FOLDER", folderId }));
}
