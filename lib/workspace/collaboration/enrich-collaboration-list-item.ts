import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  computeAuthorizedReadableResourceIds,
  type WorkspaceActorContext,
} from "@/lib/workspace/access/workspace-authorization";
import { deriveWorkspaceDocumentLifecycle, deriveWorkspaceFolderLifecycle } from "@/lib/workspace/lifecycle/lifecycle-domain";

export const collaborationResourceSelect = {
  resourceType: true,
  folderId: true,
  documentId: true,
  folder: { select: { id: true, tenantId: true, name: true, archivedAt: true, trashedAt: true } },
  document: { select: { id: true, tenantId: true, name: true, folderId: true, status: true, archivedAt: true, trashedAt: true } },
} as const satisfies Prisma.WorkspaceFavoriteSelect & Prisma.WorkspaceRecentAccessSelect;

type ResourceRow = Prisma.WorkspaceFavoriteGetPayload<{ select: typeof collaborationResourceSelect }>;

export function collaborationReadScope(input: { tenantId: string; userId: string; actor: WorkspaceActorContext }) {
  const { actor, tenantId, userId } = input;
  if (actor.identity.tenantId !== tenantId || actor.identity.userId !== userId ||
      actor.graph.tenantId !== tenantId || actor.membership.tenantId !== tenantId) return null;
  const readable = computeAuthorizedReadableResourceIds(actor);
  if (!readable.folderIds.length && !readable.documentIds.length) return null;
  const where = {
    tenantId, userId,
    OR: [
      { resourceType: "FOLDER", folderId: { in: [...readable.folderIds] }, documentId: null, folder: { is: { tenantId } } },
      { resourceType: "DOCUMENT", documentId: { in: [...readable.documentIds] }, folderId: null, document: { is: { tenantId } } },
    ],
  } satisfies Prisma.WorkspaceFavoriteWhereInput & Prisma.WorkspaceRecentAccessWhereInput;
  return { where, folderIds: new Set(readable.folderIds), documentIds: new Set(readable.documentIds) };
}

type Scope = NonNullable<ReturnType<typeof collaborationReadScope>>;
type Display = {
  resourceType: "FOLDER" | "DOCUMENT";
  resourceId: string;
  lifecycle: "ACTIVE" | "ARCHIVED" | "TRASHED";
  name: string;
  parentFolderName: string | null;
};

/** Resolve authorized parent names in one bounded query. A document grant is
 * not authority to disclose its containing folder's label. */
export async function collaborationDisplays<T extends ResourceRow>(rows: T[], scope: Scope): Promise<Array<{ row: T; display: Display }>> {
  const tenantId = scope.where.tenantId;
  const parentIds = new Set<string>();
  const verified: Array<{ row: T; display: Display; parentId: string | null }> = [];
  for (const row of rows) {
    if (row.resourceType === "FOLDER" && row.folderId && row.documentId === null &&
        row.folder?.id === row.folderId && row.folder.tenantId === tenantId && scope.folderIds.has(row.folderId)) {
      verified.push({ row, parentId: null, display: {
        resourceType: "FOLDER", resourceId: row.folderId, lifecycle: deriveWorkspaceFolderLifecycle(row.folder),
        name: row.folder.name, parentFolderName: null,
      } });
    } else if (row.resourceType === "DOCUMENT" && row.documentId && row.folderId === null &&
        row.document?.id === row.documentId && row.document.tenantId === tenantId && scope.documentIds.has(row.documentId)) {
      const parentId = row.document.folderId;
      if (parentId && scope.folderIds.has(parentId)) parentIds.add(parentId);
      verified.push({ row, parentId, display: {
        resourceType: "DOCUMENT", resourceId: row.documentId, lifecycle: deriveWorkspaceDocumentLifecycle(row.document),
        name: row.document.name, parentFolderName: null,
      } });
    }
  }

  const parents = parentIds.size ? await prisma.workspaceFolder.findMany({
    where: { tenantId, id: { in: [...parentIds] } },
    select: { id: true, name: true },
  }) : [];
  const labels = new Map(parents.map(parent => [parent.id, parent.name]));
  return verified.map(({ row, display, parentId }) => ({
    row, display: { ...display, parentFolderName: parentId ? labels.get(parentId) ?? null : null },
  }));
}
