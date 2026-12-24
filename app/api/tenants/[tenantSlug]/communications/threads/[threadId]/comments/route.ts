/**
 * GET  /api/tenants/[tenantSlug]/communications/threads/[threadId]/comments
 * POST /api/tenants/[tenantSlug]/communications/threads/[threadId]/comments
 *
 * COMM-01A/01B: Tenant-scoped internal comments API.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireApiTenantContextForSlug } from "@/lib/tenants/active-tenant";
import { getCommunicationThreadByIdForTenant } from "@/lib/communication/thread-service";
import { requireInternalCommentAccessForThread } from "@/lib/communication/internal-comment-api-access";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { createInternalComment, listInternalComments } from "@/lib/communication/comment-service";
import { enrichInternalComments } from "@/lib/communication/comment-enrichment";

type Context = { params: Promise<{ tenantSlug: string; threadId: string }> };

function mapServiceError(error: unknown) {
  if (error instanceof CommunicationServiceError) {
    const status =
      error.code === "THREAD_NOT_FOUND" || error.code === "COMMENT_NOT_FOUND"
        ? 404
        : error.code === "TENANT_FORBIDDEN" ||
            error.code === "MENTION_FORBIDDEN" ||
            error.code === "COMMENT_FORBIDDEN"
          ? 403
          : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  console.error("Communication comments route failed:", error);
  return NextResponse.json({ error: "Kommentare konnten nicht verarbeitet werden." }, { status: 500 });
}

export async function GET(request: NextRequest, context: Context) {
  const { tenantSlug, threadId } = await context.params;

  const tenantResult = await requireApiTenantContextForSlug(tenantSlug);
  if (!tenantResult.ok) {
    return NextResponse.json({ error: tenantResult.error }, { status: tenantResult.status });
  }

  const thread = await getCommunicationThreadByIdForTenant(tenantResult.tenantId, threadId, true);
  if (!thread) {
    return NextResponse.json({ error: "Kommunikations-Thread nicht gefunden." }, { status: 404 });
  }

  const access = await requireInternalCommentAccessForThread({
    tenantId: tenantResult.tenantId,
    tenantKey: tenantResult.tenant.key,
    targetType: thread.targetType,
    targetId: thread.targetId,
    mode: "view",
  });
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  try {
    const personInternal = thread.targetType === "PERSON";
    const before = personInternal ? new URL(request.url).searchParams.get("before") : null;
    const comments = await listInternalComments(tenantResult.tenantId, threadId, { personInternal, before });
    const visible = personInternal ? comments.slice(0, 50).reverse() : comments;
    const enriched = await enrichInternalComments(tenantResult.tenantId, visible);
    return NextResponse.json({ comments: enriched, ...(personInternal ? { nextCursor: comments.length > 50 ? visible[0].id : null } : {}) });
  } catch (error) {
    return mapServiceError(error);
  }
}

export async function POST(request: NextRequest, context: Context) {
  const { tenantSlug, threadId } = await context.params;

  const tenantResult = await requireApiTenantContextForSlug(tenantSlug);
  if (!tenantResult.ok) {
    return NextResponse.json({ error: tenantResult.error }, { status: tenantResult.status });
  }

  const thread = await getCommunicationThreadByIdForTenant(tenantResult.tenantId, threadId, true);
  if (!thread) {
    return NextResponse.json({ error: "Kommunikations-Thread nicht gefunden." }, { status: 404 });
  }

  const access = await requireInternalCommentAccessForThread({
    tenantId: tenantResult.tenantId,
    tenantKey: tenantResult.tenant.key,
    targetType: thread.targetType,
    targetId: thread.targetId,
    mode: "write",
  });
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const session = await auth();
  const actorUserId = session?.user?.effectiveUserId ?? session?.user?.id ?? null;
  if (!actorUserId) {
    return NextResponse.json({ error: "Nicht authentifiziert." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      body?: string;
      mentionedUserIds?: string[];
    };

    if (typeof body.body !== "string" || !body.body.trim() || (body.mentionedUserIds !== undefined && (!Array.isArray(body.mentionedUserIds) || body.mentionedUserIds.length > 20 || body.mentionedUserIds.some(id => typeof id !== "string" || id.length > 150)))) {
      return NextResponse.json({ error: "body ist erforderlich." }, { status: 400 });
    }

    const comment = await createInternalComment(
      tenantResult.tenantId,
      threadId,
      actorUserId,
      body.body,
      body.mentionedUserIds ?? [],
    );

    const [enriched] = await enrichInternalComments(tenantResult.tenantId, [comment]);
    return NextResponse.json({ comment: enriched }, { status: 201 });
  } catch (error) {
    return mapServiceError(error);
  }
}
