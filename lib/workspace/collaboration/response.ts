import { NextResponse } from "next/server";
import type { WorkspaceApiActorResult } from "@/lib/workspace/workspace-api-actor";

/** No private workspace discovery metadata in browser/proxy caches. */
export function collaborationJson(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

/** Optional binding for the mounted workspace so an old tab cannot retrieve
 * or mutate the newly selected tenant's favorites/recents. Never grants access:
 * canonical current API actor remains authoritative. Older callers without
 * binding keep their existing authenticated path. */
export function matchesCollaborationScope(request: Request | undefined, access: Extract<WorkspaceApiActorResult, { ok: true }>) {
  const tenant = request?.headers.get("x-sce-workspace-tenant");
  const actor = request?.headers.get("x-sce-workspace-actor");
  if (tenant == null && actor == null) return true;
  return tenant === access.tenantId && actor === access.actorUserId;
}

export async function readCollaborationBody(request: Request): Promise<{
  resourceType: "FOLDER" | "DOCUMENT"; resourceId: string; versionId?: string | null;
} | null> {
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const body = value as Record<string, unknown>;
    if ((body.resourceType !== "FOLDER" && body.resourceType !== "DOCUMENT") ||
        typeof body.resourceId !== "string" || !body.resourceId.trim() || body.resourceId.length > 200 ||
        (body.versionId !== undefined && body.versionId !== null &&
          (typeof body.versionId !== "string" || !body.versionId.trim() || body.versionId.length > 200)) ||
        (body.resourceType === "FOLDER" && body.versionId != null)) return null;
    return { resourceType: body.resourceType, resourceId: body.resourceId, versionId: body.versionId as string | null | undefined };
  } catch {
    return null;
  }
}
