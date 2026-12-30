import type { NextRequest } from "next/server";
import { collaborationJson, matchesCollaborationScope, readCollaborationBody } from "@/lib/workspace/collaboration/response";

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireWorkspaceApiActor } from "@/lib/workspace/workspace-api-actor";
import {
  listWorkspaceFavorites,
  toggleWorkspaceFavorite,
} from "@/lib/workspace/collaboration/favorites-service";

export async function GET(request: NextRequest) {
  const access = await requireWorkspaceApiActor(PERMISSIONS.WORKSPACE_VIEW);
  if (!access.ok) {
    return collaborationJson({ error: access.error }, access.status);
  }
  if (!matchesCollaborationScope(request, access)) return collaborationJson({ error: "Forbidden" }, 403);

  try {
    const favorites = await listWorkspaceFavorites({
      tenantId: access.tenantId,
      userId: access.actorUserId,
      actor: access.actor,
    });
    return collaborationJson({ favorites });
  } catch {
    return collaborationJson({ error: "Unable to load workspace discovery." }, 500);
  }
}

export async function POST(request: NextRequest) {
  const access = await requireWorkspaceApiActor(PERMISSIONS.WORKSPACE_VIEW);
  if (!access.ok) {
    return collaborationJson({ error: access.error }, access.status);
  }

  if (!matchesCollaborationScope(request, access)) return collaborationJson({ error: "Forbidden" }, 403);
  const body = await readCollaborationBody(request);
  if (!body) return collaborationJson({ error: "Invalid payload." }, 400);

  try {
    const result = await toggleWorkspaceFavorite({
      tenantId: access.tenantId,
      userId: access.actorUserId,
      actor: access.actor,
      resourceType: body.resourceType,
      resourceId: body.resourceId,
    });
    return collaborationJson(result);
  } catch {
    return collaborationJson({ error: "Not found." }, 404);
  }
}
