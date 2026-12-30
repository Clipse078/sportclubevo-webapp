import {
  WorkspaceCollaborationResourceType,
  WorkspaceResourceType,
} from "@prisma/client";

import { prisma } from "@/lib/db/prisma";
import type { WorkspaceActorContext } from "@/lib/workspace/access/workspace-authorization";
import {
  canWorkspaceView,
} from "@/lib/workspace/access/workspace-authorization";
import { collaborationReadScope, collaborationResourceSelect, collaborationDisplays } from "@/lib/workspace/collaboration/enrich-collaboration-list-item";

const MAX_RECENT_ROWS = 50;
const MAX_RECENT_RETURN = 20;

export type WorkspaceRecentListItem = {
  resourceType: "FOLDER" | "DOCUMENT";
  resourceId: string;
  versionId: string | null;
  lifecycle: "ACTIVE" | "ARCHIVED" | "TRASHED";
  accessedAt: string;
  name: string;
  parentFolderName: string | null;
};

export async function recordWorkspaceRecentAccess(input: {
  tenantId: string;
  userId: string;
  actor: WorkspaceActorContext;
  resourceType: "FOLDER" | "DOCUMENT";
  resourceId: string;
  versionId?: string | null;
}): Promise<void> {
  if (input.actor.identity.tenantId !== input.tenantId || input.actor.identity.userId !== input.userId) return;
  const resourceId = input.resourceId.trim();
  if (!resourceId) return;

  if (input.resourceType === "FOLDER") {
    if (
      !canWorkspaceView(input.actor, {
        resourceType: WorkspaceResourceType.FOLDER,
        folderId: resourceId,
      })
    ) {
      return;
    }

    await prisma.workspaceRecentAccess.create({
      data: {
        tenantId: input.tenantId,
        userId: input.userId,
        resourceType: WorkspaceCollaborationResourceType.FOLDER,
        folderId: resourceId,
      },
    });
  } else {
    if (
      !canWorkspaceView(input.actor, {
        resourceType: WorkspaceResourceType.DOCUMENT,
        documentId: resourceId,
      })
    ) {
      return;
    }

    const versionId = input.versionId?.trim() || null;
    if (versionId && !await prisma.workspaceDocumentVersion.findFirst({ where: { id: versionId, documentId: resourceId, tenantId: input.tenantId }, select: { id: true } })) return;
    await prisma.workspaceRecentAccess.create({
      data: {
        tenantId: input.tenantId,
        userId: input.userId,
        resourceType: WorkspaceCollaborationResourceType.DOCUMENT,
        documentId: resourceId,
        versionId,
      },
    });
  }

  const overflow = await prisma.workspaceRecentAccess.findMany({
    where: { tenantId: input.tenantId, userId: input.userId },
    orderBy: { accessedAt: "desc" },
    skip: MAX_RECENT_ROWS,
    select: { id: true },
  });

  if (overflow.length > 0) {
    await prisma.workspaceRecentAccess.deleteMany({
      where: { id: { in: overflow.map((r) => r.id) } },
    });
  }
}

export async function listWorkspaceRecent(input: {
  tenantId: string;
  userId: string;
  actor: WorkspaceActorContext;
}): Promise<WorkspaceRecentListItem[]> {
  const scope = collaborationReadScope(input);
  if (!scope) return [];
  const rows = await prisma.workspaceRecentAccess.findMany({
    where: scope.where,
    orderBy: [{ accessedAt: "desc" }, { id: "asc" }],
    take: MAX_RECENT_ROWS,
    select: { ...collaborationResourceSelect, accessedAt: true, versionId: true },
  });
  const versionIds = [...new Set(rows.filter(row => row.resourceType === "DOCUMENT" && row.versionId).map(row => row.versionId!))];
  const versions = versionIds.length ? await prisma.workspaceDocumentVersion.findMany({
    where: { tenantId: input.tenantId, id: { in: versionIds }, documentId: { in: [...scope.documentIds] } },
    select: { id: true, documentId: true },
  }) : [];
  const versionDocuments = new Map(versions.map(version => [version.id, version.documentId]));
  const seen = new Set<string>();
  const items: WorkspaceRecentListItem[] = [];
  for (const { row, display } of await collaborationDisplays(rows, scope)) {
    // The discovery links open the document, not an individual version. Keep
    // only the newest visit per actual document/folder rather than duplicates.
    const key = display.resourceType + ":" + display.resourceId;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      ...display,
      versionId: display.resourceType === "DOCUMENT" && row.versionId && versionDocuments.get(row.versionId) === display.resourceId ? row.versionId : null,
      accessedAt: row.accessedAt.toISOString(),
    });
    if (items.length >= MAX_RECENT_RETURN) break;
  }
  return items;
}
