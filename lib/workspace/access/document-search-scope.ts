import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { ApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { isTenantClubAdmin } from "@/lib/roles/is-tenant-club-admin";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { createEmptyWorkspaceResourceGraph, type WorkspaceResourceGraph } from "./resource-graph";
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

import type { WorkspaceAccessGrantSnapshot } from "./types";

type FolderNode = WorkspaceResourceGraph["folders"] extends Map<string, infer T> ? T : never;
type DocumentNode = WorkspaceResourceGraph["documents"] extends Map<string, infer T> ? T : never;
type NamedFolder = FolderNode & { name: string };
type NamedDocument = DocumentNode & { name: string };
type Candidate = NamedFolder | NamedDocument;
type Payload = { candidates: Candidate[]; folders: FolderNode[]; grants: WorkspaceAccessGrantSnapshot[] };
const literal = (value: string) => value.replace(/[\\%_]/g, "\\$&");

/**
 * A single read-only PostgreSQL snapshot reads matching metadata and ONLY its
 * active ancestor graph and grants. No result cap before canonical authorization,
 * no cross-request cache or exceptional access. UNION terminates malformed cycles;
 * the canonical chain validator rejects broken/cyclic paths even for admins.
 */
async function loadSearchGraph(tenantId: string, kind: "document" | "folder", text: string) {
  const conditions = text.trim().split(/\s+/).map(word => Prisma.sql`r."name" ILIKE ${"%" + literal(word) + "%"}`);
  // Current version IDs and scan version IDs are unique. Use null-safe set
  // membership for the exact (version, document) and clean-scan checks.
  // COALESCE keeps membership as a subplan instead of a flattenable join;
  // this avoids repeated tenant-wide index scans on poorly estimated corpora.
  // A missing current version, missing scan, or wrong tenant never matches.
  const candidates = kind === "document" ? Prisma.sql`
    SELECT r."id", r."name", r."folderId", r."accessInheritanceMode"
    FROM "WorkspaceDocument" r
    WHERE r."tenantId" = ${tenantId} AND r."status" = 'ACTIVE'
      AND r."archivedAt" IS NULL AND r."trashedAt" IS NULL
      AND COALESCE((r."currentVersionId", r."id") IN (
        SELECT v."id", v."documentId" FROM "WorkspaceDocumentVersion" v
        WHERE v."tenantId" = ${tenantId} AND v."status" = 'CURRENT'
          AND COALESCE(v."id" IN (
            SELECT s."workspaceDocumentVersionId" FROM "WorkspaceDocumentVersionScan" s
            WHERE s."tenantId" = ${tenantId} AND s."state" = 'CLEAN'
          ), FALSE)
      ), FALSE)
      AND ${Prisma.join(conditions, " AND ")}
  ` : Prisma.sql`
    SELECT r."id", r."name", r."parentId", r."accessInheritanceMode"
    FROM "WorkspaceFolder" r
    WHERE r."tenantId" = ${tenantId} AND r."archivedAt" IS NULL AND r."trashedAt" IS NULL
      AND ${Prisma.join(conditions, " AND ")}
  `;
  const anchor = kind === "document" ? Prisma.sql`c."folderId"` : Prisma.sql`c."id"`;
  const documentGrants = kind === "document"
    ? Prisma.sql`OR g."documentId" IN (SELECT "id" FROM candidates)` : Prisma.empty;
  const rows = await prisma.$queryRaw<{ payload: Payload }[]>(Prisma.sql`
    WITH RECURSIVE candidates AS (${candidates}), ancestors AS (
      SELECT f."id", f."parentId", f."accessInheritanceMode"
      FROM "WorkspaceFolder" f JOIN candidates c ON f."id" = ${anchor}
      WHERE f."tenantId" = ${tenantId} AND f."archivedAt" IS NULL AND f."trashedAt" IS NULL
      UNION
      SELECT p."id", p."parentId", p."accessInheritanceMode"
      FROM "WorkspaceFolder" p JOIN ancestors a ON p."id" = a."parentId"
      WHERE p."tenantId" = ${tenantId} AND p."archivedAt" IS NULL AND p."trashedAt" IS NULL
    ), grants AS (
      SELECT g."id", g."tenantId", g."resourceType", g."folderId", g."documentId",
        g."subjectType", g."accessLevel", g."personId", g."orgUnitId", g."teamId",
        g."roleFunctionKey", g."roleScopeOrgUnitId", g."roleScopeTeamId"
      FROM "WorkspaceAccessGrant" g
      WHERE g."tenantId" = ${tenantId}
        AND (g."folderId" IN (SELECT "id" FROM ancestors) ${documentGrants})
    )
    SELECT json_build_object(
      'candidates', COALESCE((SELECT json_agg(c) FROM candidates c), '[]'::json),
      'folders', COALESCE((SELECT json_agg(a) FROM ancestors a), '[]'::json),
      'grants', COALESCE((SELECT json_agg(g) FROM grants g), '[]'::json)
    ) AS payload
  `);
  const graph = createEmptyWorkspaceResourceGraph(tenantId);
  const payload = rows[0]?.payload;
  if (!payload) return { graph, candidates: [] };
  for (const folder of payload.folders) graph.folders.set(folder.id, folder);
  for (const candidate of payload.candidates) {
    if ("folderId" in candidate) graph.documents.set(candidate.id, candidate);
  }
  for (const grant of payload.grants) {
    if (grant.folderId) graph.folderGrants.set(grant.folderId, [...(graph.folderGrants.get(grant.folderId) ?? []), grant]);
    if (grant.documentId) graph.documentGrants.set(grant.documentId, [...(graph.documentGrants.get(grant.documentId) ?? []), grant]);
  }
  return { graph, candidates: payload.candidates };
}

export async function resolveWorkspaceSearchCandidates(
  access: ApiTenantPermissionContext, tenantKey: string, kind: "document" | "folder", text: string,
): Promise<{ id: string; name: string }[]> {
  const { tenantId, actorUserId, permissionKeys } = access;
  if (!tenantId || !actorUserId || !hasWorkspaceTenantViewCapability(permissionKeys) || text.trim().length < 2) return [];
  const [{ graph, candidates }, account] = await Promise.all([
    loadSearchGraph(tenantId, kind, text),
    prisma.user.findFirst({
      where: { id: actorUserId, isActive: true,
        tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } } },
      select: { person: { select: { id: true, tenantId: true, isActive: true } } },
    }),
  ]);
  if (!account || !candidates.length) return [];
  const personId = account.person?.tenantId === tenantId && account.person.isActive ? account.person.id : null;
  let actor: WorkspaceActorContext;
  if (needsDynamicMembership(graph)) {
    actor = await createWorkspaceActorContext({ tenantId, userId: actorUserId, personId, permissionKeys, graph });
  } else {
    const possibleAdmin = !!tenantKey.trim() && access.roleKeys.includes(getTenantClubAdminRoleKey(tenantKey));
    actor = {
      identity: { tenantId, userId: actorUserId, personId },
      membership: { tenantId, personId, orgUnitIds: new Set(), teamIds: new Set(), roleAssignments: [] },
      permissionKeys, graph,
      isCanonicalTenantClubAdmin: possibleAdmin && await isTenantClubAdmin(actorUserId, tenantId, tenantKey),
    };
  }
  return candidates.filter(row => canWorkspaceView(actor, kind === "document"
    ? { resourceType: "DOCUMENT", documentId: row.id } : { resourceType: "FOLDER", folderId: row.id }))
    .map(({ id, name }) => ({ id, name }));
}
