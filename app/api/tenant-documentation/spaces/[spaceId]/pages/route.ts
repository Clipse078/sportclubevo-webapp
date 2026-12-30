import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createDocumentationPage, DocumentationPageCreateError, slugifyDocumentationTitle } from "@/lib/tenant-documentation/page-tree-service";
import { requireTenantDocumentationApiActor } from "@/lib/tenant-documentation/tenant-documentation-api-actor";

type RouteContext = { params: Promise<{ spaceId: string }> };
function response(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, context: RouteContext) {
  const access = await requireTenantDocumentationApiActor(PERMISSIONS.TENANT_DOCUMENTATION_EDIT);
  if (!access.ok) return response({ error: access.error }, access.status);
  const { spaceId } = await context.params;
  let value: unknown;
  try { value = await request.json(); } catch { return response({ error: "Invalid JSON" }, 400); }
  if (!value || typeof value !== "object" || Array.isArray(value)) return response({ error: "Invalid payload" }, 400);
  const { title, parentId } = value as Record<string, unknown>;
  if (typeof title !== "string" || !title.trim() || title.trim().length > 120 ||
      (parentId != null && (typeof parentId !== "string" || !parentId.trim() || parentId.length > 200))) {
    return response({ error: "Invalid payload" }, 400);
  }
  try {
    const page = await createDocumentationPage({
      actor: access.actor, actorUserId: access.actorUserId, spaceId,
      parentId: parentId == null ? null : parentId, title: title.trim(), slug: slugifyDocumentationTitle(title), allowSlugSuffix: true,
    });
    return response({ page: { id: page.id, title: page.title, href: `/dashboard/dokumentation/p/${page.id}` } }, 200);
  } catch (error) {
    if (error instanceof DocumentationPageCreateError) return response({ error: error.message }, error.status);
    const conflict = error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code);
    return response({ error: "Create failed. Please retry." }, conflict ? 409 : 500);
  }
}
