import "server-only";
import type { ApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { resolveWorkspaceSearchCandidates } from "@/lib/workspace/access/document-search-scope";
import { buildWorkspaceInternalLink } from "@/lib/workspace/internal-links";
import { foldSearch } from "./query";
import type { RecordResult } from "./records";

async function searchWorkspaceRecords(access: ApiTenantPermissionContext, text: string, tenantKey: string, kind: "document" | "folder"): Promise<RecordResult[]> {
  const rows = await resolveWorkspaceSearchCandidates(access, tenantKey, kind, text);
  const term = foldSearch(text);
  const rank = (name: string) => {
    const title = foldSearch(name);
    return title === term ? 3 : title.startsWith(term) ? 2 : title.includes(term) ? 1 : 0;
  };
  // Authorization has already succeeded for every returned candidate.
  return rows.filter(row => /^[A-Za-z0-9_-]+$/.test(row.id) && row.name.trim())
    .sort((a,b) => rank(b.name) - rank(a.name) || a.name.localeCompare(b.name, "de-CH") || a.id.localeCompare(b.id))
    .slice(0, 16).map(row => ({
      kind: kind === "document" ? "documents" : "folders", title: row.name,
      href: kind === "document" ? buildWorkspaceInternalLink({ type: "document", documentId: row.id })
        : buildWorkspaceInternalLink({ type: "folder", folderId: row.id }),
      reference: null, status: null,
    }));
}
export const searchDocumentRecords = (access: ApiTenantPermissionContext, text: string, tenantKey: string) =>
  searchWorkspaceRecords(access, text, tenantKey, "document");
export const searchFolderRecords = (access: ApiTenantPermissionContext, text: string, tenantKey: string) =>
  searchWorkspaceRecords(access, text, tenantKey, "folder");
