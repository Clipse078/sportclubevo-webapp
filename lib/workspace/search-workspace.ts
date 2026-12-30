import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { WorkspaceReadWhere } from "./access/query-predicate";

export const WORKSPACE_SEARCH_LIMIT = 50;
export type WorkspaceSearchType = "all" | "folder" | "pdf" | "image" | "other";
export type WorkspaceSearchSort = "name" | "modified";
export type WorkspaceSearchInput = { q: string; type: WorkspaceSearchType; sort: WorkspaceSearchSort };
export type WorkspaceSearchResult = { id: string; kind: "folder" | "document"; name: string; parentName: string | null; mimeType: string | null; updatedAt: Date };
export function parseWorkspaceSearch(params: { q?: unknown; type?: unknown; sort?: unknown }): WorkspaceSearchInput {
  const q = typeof params.q === "string" ? params.q.trim().slice(0,120) : "";
  const type = params.type === "folder" || params.type === "pdf" || params.type === "image" || params.type === "other" ? params.type : "all";
  return { q, type, sort: params.sort === "modified" ? "modified" : "name" };
}
const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase();
/** Active rooted tenant resources, authorized IDs BEFORE matching/sorting/limit.
 * Only the current version's filename participates; never select storage or
 * unauthorized parent metadata. Empty search deliberately issues no DB query. */
export async function searchWorkspace(input: WorkspaceSearchInput, tenantId: string, readWhere: WorkspaceReadWhere): Promise<{ rows: WorkspaceSearchResult[]; truncated: boolean }> {
  if (!tenantId || readWhere.folderWhere.tenantId !== tenantId || readWhere.documentWhere.tenantId !== tenantId) return { rows: [], truncated: false };
  const terms=fold(input.q).split(/\s+/).filter(Boolean);
  if (!terms.length || (!readWhere.folderIds.length && !readWhere.documentIds.length)) return { rows: [], truncated: false };
  const match=Prisma.join(terms.map(term=>Prisma.sql`strpos(folded, ${term}) > 0`)," AND ");
  const kind = input.type === "folder" ? Prisma.sql`kind='folder'` :
    input.type === "pdf" ? Prisma.sql`kind='document' AND lower("mimeType")='application/pdf'` :
    input.type === "image" ? Prisma.sql`kind='document' AND lower("mimeType") LIKE 'image/%'` :
    input.type === "other" ? Prisma.sql`kind='document' AND ("mimeType" IS NULL OR (lower("mimeType") <> 'application/pdf' AND lower("mimeType") NOT LIKE 'image/%'))` : Prisma.sql`TRUE`;
  const order = input.sort === "modified" ? Prisma.sql`"updatedAt" DESC, lower(name), kind, id` : Prisma.sql`lower(name), kind, id`;
  const rows=await prisma.$queryRaw<WorkspaceSearchResult[]>`
    WITH RECURSIVE active AS (
      SELECT id, "parentId", name, "updatedAt", 0 AS depth
      FROM "WorkspaceFolder" WHERE "tenantId"=${tenantId} AND "parentId" IS NULL AND "archivedAt" IS NULL AND "trashedAt" IS NULL
      UNION ALL
      SELECT f.id, f."parentId", f.name, f."updatedAt", a.depth+1
      FROM "WorkspaceFolder" f JOIN active a ON f."parentId"=a.id
      WHERE f."tenantId"=${tenantId} AND f."archivedAt" IS NULL AND f."trashedAt" IS NULL AND a.depth<255
    ),
    readable_folders AS (SELECT id FROM jsonb_array_elements_text(${JSON.stringify(readWhere.folderIds)}::jsonb) AS ids(id)),
    readable_docs AS (SELECT id FROM jsonb_array_elements_text(${JSON.stringify(readWhere.documentIds)}::jsonb) AS ids(id)),
    resources AS (
      SELECT a.id, 'folder'::text AS kind, a.name, p.name AS "parentName", NULL::text AS "mimeType", a."updatedAt", a.name AS haystack
      FROM active a JOIN readable_folders rf ON rf.id=a.id
      LEFT JOIN readable_folders rp ON rp.id=a."parentId" LEFT JOIN active p ON p.id=rp.id
      UNION ALL
      SELECT d.id, 'document'::text AS kind, d.name, p.name AS "parentName", v."mimeType", d."updatedAt", d.name || ' ' || COALESCE(v.filename,'') AS haystack
      FROM "WorkspaceDocument" d JOIN readable_docs rd ON rd.id=d.id
      LEFT JOIN active a ON a.id=d."folderId"
      LEFT JOIN readable_folders rp ON rp.id=d."folderId" LEFT JOIN active p ON p.id=rp.id
      LEFT JOIN "WorkspaceDocumentVersion" v ON v.id=d."currentVersionId" AND v."tenantId"=d."tenantId" AND v."documentId"=d.id
      WHERE d."tenantId"=${tenantId} AND d.status='ACTIVE' AND d."archivedAt" IS NULL AND d."trashedAt" IS NULL AND (d."folderId" IS NULL OR a.id IS NOT NULL)
    ),
    normalized AS (SELECT *, regexp_replace(lower(normalize(haystack,NFKD)), '[\u0300-\u036f]', '', 'g') AS folded FROM resources)
    SELECT id, kind, name, "parentName", "mimeType", "updatedAt" FROM normalized WHERE ${kind} AND ${match}
    ORDER BY ${order} LIMIT ${WORKSPACE_SEARCH_LIMIT+1}
  `;
  return {rows: rows.slice(0,WORKSPACE_SEARCH_LIMIT), truncated: rows.length>WORKSPACE_SEARCH_LIMIT};
}
