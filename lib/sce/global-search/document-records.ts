import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { ApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { resolveWorkspaceDocumentSearchIds, resolveWorkspaceFolderSearchIds } from "@/lib/workspace/access/document-search-scope";
import { hasWorkspaceTenantViewCapability } from "@/lib/workspace/access/workspace-authorization";
import { buildWorkspaceInternalLink } from "@/lib/workspace/internal-links";
import type { RecordResult } from "./records";

const CANDIDATES = 16;
const literal = (value: string) => value.replace(/[\\%_]/g, "\\$&");

/** Explicit document scope only: the canonical Workspace ACL graph is not
 * loaded for each general header search. No exceptional/break-glass access,
 * content, storage metadata or downloads are included in autocomplete. */
export async function searchDocumentRecords(access: ApiTenantPermissionContext, text: string, tenantKey: string): Promise<RecordResult[]> {
  if (!access.tenantId || text.trim().length < 2 || !hasWorkspaceTenantViewCapability(access.permissionKeys)) return [];
  const { tenantId } = access;
  const documentIds = await resolveWorkspaceDocumentSearchIds(access, tenantKey);
  if (!documentIds.length) return [];

  // The normal Workspace ACL supplies authorised IDs. In the same bounded
  // query, require the active document, its actual CURRENT version and a positive
  // same-tenant scan. SQL's column-to-column join prevents corrupt cross-document
  // pointers from consuming candidates. All values (including literal LIKE
  // patterns and the JSON ID array) are bound parameters, never interpolated SQL.
  const words = text.trim().split(/\s+/);
  const conditions = words.map(word => Prisma.sql`d."name" ILIKE ${"%" + literal(word) + "%"}`);
  const rows = await prisma.$queryRaw<{ id: string; name: string }[]>(Prisma.sql`
    SELECT d."id", d."name"
    FROM "WorkspaceDocument" d
    JOIN "WorkspaceDocumentVersion" v ON v."id" = d."currentVersionId"
      AND v."documentId" = d."id" AND v."tenantId" = d."tenantId"
    JOIN "WorkspaceDocumentVersionScan" s ON s."workspaceDocumentVersionId" = v."id"
      AND s."tenantId" = d."tenantId"
    WHERE d."tenantId" = ${tenantId}
      AND d."id" IN (SELECT jsonb_array_elements_text(CAST(${JSON.stringify(documentIds)} AS jsonb)))
      AND d."status" = 'ACTIVE' AND d."archivedAt" IS NULL AND d."trashedAt" IS NULL
      AND v."status" = 'CURRENT' AND s."state" = 'CLEAN'
      AND ${Prisma.join(conditions, " AND ")}
    ORDER BY CASE WHEN lower(d."name") = lower(${text}) THEN 0
      WHEN d."name" ILIKE ${literal(text) + "%"} THEN 1 ELSE 2 END, d."name", d."id"
    LIMIT ${CANDIDATES}
  `);
  return rows.filter(row => /^[A-Za-z0-9_-]+$/.test(row.id) && row.name.trim()).map(row => ({
    kind: "documents", title: row.name, href: buildWorkspaceInternalLink({ type: "document", documentId: row.id }),
    reference: null, status: null,
  }));
}

/** Explicit Ordner scope only, with the normal canonical folder ACL before ranking. */
export async function searchFolderRecords(access: ApiTenantPermissionContext, text: string, tenantKey: string): Promise<RecordResult[]> {
  if (!access.tenantId || text.trim().length < 2 || !hasWorkspaceTenantViewCapability(access.permissionKeys)) return [];
  const folderIds = await resolveWorkspaceFolderSearchIds(access, tenantKey);
  if (!folderIds.length) return [];
  const conditions = text.trim().split(/\s+/).map(word => Prisma.sql`f."name" ILIKE ${"%" + literal(word) + "%"}`);
  const rows = await prisma.$queryRaw<{ id: string; name: string }[]>(Prisma.sql`
    SELECT f."id", f."name" FROM "WorkspaceFolder" f
    WHERE f."tenantId" = ${access.tenantId}
      AND f."id" IN (SELECT jsonb_array_elements_text(CAST(${JSON.stringify(folderIds)} AS jsonb)))
      AND f."archivedAt" IS NULL AND f."trashedAt" IS NULL
      AND ${Prisma.join(conditions, " AND ")}
    ORDER BY CASE WHEN lower(f."name") = lower(${text}) THEN 0
      WHEN f."name" ILIKE ${literal(text) + "%"} THEN 1 ELSE 2 END, f."name", f."id"
    LIMIT ${CANDIDATES}
  `);
  return rows.filter(row => /^[A-Za-z0-9_-]+$/.test(row.id) && row.name.trim()).map(row => ({
    kind: "folders", title: row.name, href: buildWorkspaceInternalLink({ type: "folder", folderId: row.id }),
    reference: null, status: null,
  }));
}
