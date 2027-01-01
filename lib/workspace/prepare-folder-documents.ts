import type { WorkspaceFolderDto } from "@/lib/workspace/dto";
import { listWorkspaceDocuments } from "@/lib/workspace/document-service";
import { enrichWorkspaceDocumentListWithCurrentVersionScan } from "@/lib/workspace/enrich-workspace-document-list-scan";

/** One request-local pipeline. The verified folder read must resolve before
 * its tenant/folder/authorized-document query; null never reads any file.
 * Call alongside independent folder-tree/lifecycle reads, and join in the
 * same Promise.all so rejected requests remain handled. */
export function prepareWorkspaceFolderDocuments(input: {
  folder: Promise<WorkspaceFolderDto | null>;
  tenantId: string;
  authorizedDocumentIds: readonly string[];
}) {
  return input.folder.then(async folder => {
    if (!folder) return null;
    const documents = await listWorkspaceDocuments({
      tenantId: input.tenantId,
      folderId: folder.id,
      authorizedDocumentIds: [...input.authorizedDocumentIds],
    });
    return enrichWorkspaceDocumentListWithCurrentVersionScan(input.tenantId, documents);
  });
}
