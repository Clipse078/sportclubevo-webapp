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

export type WorkspaceFavoriteListItem = {
  resourceType: "FOLDER" | "DOCUMENT";
  resourceId: string;
  lifecycle: "ACTIVE" | "ARCHIVED" | "TRASHED";
  createdAt: string;
  name: string;
  parentFolderName: string | null;
};

export async function toggleWorkspaceFavorite(input: {
  tenantId: string;
  userId: string;
  actor: WorkspaceActorContext;
  resourceType: "FOLDER" | "DOCUMENT";
  resourceId: string;
}): Promise<{ favorited: boolean }> {
  if (input.actor.identity.tenantId !== input.tenantId || input.actor.identity.userId !== input.userId) throw new Error("Resource not accessible.");
  const resourceId = input.resourceId.trim();
  if (!resourceId) {
    throw new Error("resourceId is required.");
  }

  if (input.resourceType === "FOLDER") {
    const canView = canWorkspaceView(input.actor, {
      resourceType: WorkspaceResourceType.FOLDER,
      folderId: resourceId,
    });
    if (!canView) {
      throw new Error("Resource not accessible.");
    }

    const existing = await prisma.workspaceFavorite.findFirst({
      where: {
        tenantId: input.tenantId,
        userId: input.userId,
        folderId: resourceId,
      },
    });

    if (existing) {
      await prisma.workspaceFavorite.delete({ where: { id: existing.id } });
      return { favorited: false };
    }

    await prisma.workspaceFavorite.create({
      data: {
        tenantId: input.tenantId,
        userId: input.userId,
        resourceType: WorkspaceCollaborationResourceType.FOLDER,
        folderId: resourceId,
      },
    });
    return { favorited: true };
  }

  const canView = canWorkspaceView(input.actor, {
    resourceType: WorkspaceResourceType.DOCUMENT,
    documentId: resourceId,
  });
  if (!canView) {
    throw new Error("Resource not accessible.");
  }

  const existing = await prisma.workspaceFavorite.findFirst({
    where: {
      tenantId: input.tenantId,
      userId: input.userId,
      documentId: resourceId,
    },
  });

  if (existing) {
    await prisma.workspaceFavorite.delete({ where: { id: existing.id } });
    return { favorited: false };
  }

  await prisma.workspaceFavorite.create({
    data: {
      tenantId: input.tenantId,
      userId: input.userId,
      resourceType: WorkspaceCollaborationResourceType.DOCUMENT,
      documentId: resourceId,
    },
  });

  return { favorited: true };
}

export async function listWorkspaceFavorites(input: {
  tenantId: string;
  userId: string;
  actor: WorkspaceActorContext;
}): Promise<WorkspaceFavoriteListItem[]> {
  const scope = collaborationReadScope(input);
  if (!scope) return [];
  const rows = await prisma.workspaceFavorite.findMany({
    where: scope.where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 100,
    select: { ...collaborationResourceSelect, createdAt: true },
  });
  return (await collaborationDisplays(rows, scope)).map(({ row, display }) => ({
    ...display, createdAt: row.createdAt.toISOString(),
  }));
}
