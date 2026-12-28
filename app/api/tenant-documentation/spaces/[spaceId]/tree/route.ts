import { NextResponse } from "next/server";

import { readAccessiblePageTree } from "@/lib/tenant-documentation/page-tree-service";
import { requireTenantDocumentationReadActor } from "@/lib/tenant-documentation/tenant-documentation-api-actor";
import { prisma } from "@/lib/db/prisma";

type RouteContext = { params: Promise<{ spaceId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const access = await requireTenantDocumentationReadActor();
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { spaceId } = await context.params;
  const space = await prisma.tenantDocumentationSpace.findFirst({
    where: { id: spaceId, tenantId: access.tenantId },
    select: { id: true, title: true, slug: true },
  });
  if (!space) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { tree, canViewSpace } = await readAccessiblePageTree(access.actor, spaceId);
  // The caller may already see an individually shared page in this space.
  // Otherwise do not disclose restricted empty-space identity or title.
  if (!tree.length && !canViewSpace) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ space, tree });
}