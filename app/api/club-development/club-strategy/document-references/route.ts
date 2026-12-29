import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive, ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { deliverCleanPrivateReference, privateReferenceUnavailable, validPrivateReferenceId } from "@/lib/workspace/reference/private-reference-download";
import { hasWorkspaceTenantViewCapability } from "@/lib/workspace/access/workspace-authorization";
import { NextRequest, NextResponse } from "next/server";
import { ClubStrategyDocumentKind } from "@prisma/client";
import {
  linkClubStrategyDocument,
  unlinkClubStrategyDocument,
  searchClubStrategyDocumentCandidates,
  listClubStrategyDocumentVersions,
  findStrategyDocumentReferenceForDownload,
} from "@/lib/club-development/club-strategy-service";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";

const VALID_KINDS = new Set(Object.values(ClubStrategyDocumentKind));

function privateJson(body: unknown, init?: ResponseInit) {
  const response = NextResponse.json(body, init);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

async function authorize(write: boolean) {
  const access = await requireStrategicApiContext(write
    ? [PERMISSIONS.TARGETS_MANAGE]
    : [PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) {
    access.response.headers.set("Cache-Control", "private, no-store");
    return access;
  }

  const { actor, tenantId, actorUserId } = access.context;
  const denied = () => ({ ok: false as const, response: privateJson({ error: "Forbidden" }, { status: 403 }) });
  if (actor.tenantId !== tenantId || actor.userId !== actorUserId ||
      !hasWorkspaceTenantViewCapability(actor.permissionKeys)) return denied();
  if (write) {
    const user = (await auth())?.user;
    if (!user || user.id !== actorUserId || user.activeTenantId !== tenantId || user.isImpersonating ||
        (user.effectiveUserId && user.effectiveUserId !== actorUserId) ||
        (user.actorUserId && user.actorUserId !== actorUserId)) return denied();
  }
  return access;
}

export async function GET(request: NextRequest) {
  let access: Awaited<ReturnType<typeof authorize>>;
  try { access = await authorize(false); } catch { return privateReferenceUnavailable(503); }
  if (!access.ok) return access.response;

  const mode = request.nextUrl.searchParams.get("mode");
  if (mode === "download") {
    const clubStrategyId = request.nextUrl.searchParams.get("clubStrategyId");
    const referenceId = request.nextUrl.searchParams.get("referenceId");
    if (request.nextUrl.searchParams.size !== 3 || !validPrivateReferenceId(clubStrategyId) ||
      !validPrivateReferenceId(referenceId)) return privateReferenceUnavailable(400);
    try {
      const user = (await auth())?.user;
      const scope = user ? ownAccountMembershipScope(user) : null;
      if (!scope || scope.userId !== access.context.actorUserId ||
        scope.tenantId !== access.context.tenantId ||
        !await isOwnAccountMembershipActive(prisma, scope)) return privateReferenceUnavailable(403);
      const version = await findStrategyDocumentReferenceForDownload(
        access.context.actor, scope.userId, clubStrategyId, referenceId,
      );
      return await deliverCleanPrivateReference(scope, version);
    } catch {
      return privateReferenceUnavailable(503);
    }
  }
  if (mode === "search") {
    const q = request.nextUrl.searchParams.get("q") ?? "";
    const options = await searchClubStrategyDocumentCandidates(
      access.context.actor,
      access.context.actorUserId,
      q,
    );
    return privateJson({ options });
  }

  if (mode === "versions") {
    const documentId = request.nextUrl.searchParams.get("documentId")?.trim() ?? "";
    if (!documentId) {
      return privateJson({ error: "documentId required" }, { status: 400 });
    }
    try {
      const versions = await listClubStrategyDocumentVersions(
        access.context.actor,
        access.context.actorUserId,
        documentId,
      );
      return privateJson(versions);
    } catch {
      return privateJson({ error: "Forbidden" }, { status: 403 });
    }
  }

  return privateJson({ error: "Unknown mode" }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const access = await authorize(true);
  if (!access.ok) return access.response;

  const body = await request.json().catch(() => ({}));
  const documentId = typeof body?.documentId === "string" ? body.documentId.trim() : "";
  const kind = body?.kind as ClubStrategyDocumentKind;
  const clubStrategyId = typeof body?.clubStrategyId === "string" ? body.clubStrategyId.trim() : "";
  const workspaceDocumentVersionId = typeof body?.workspaceDocumentVersionId === "string" ? body.workspaceDocumentVersionId.trim() : "";
  if (!clubStrategyId || !documentId || !workspaceDocumentVersionId || !VALID_KINDS.has(kind)) {
    return privateJson({ error: "Strategie, Dokument, Version und Kategorie sind erforderlich." }, { status: 400 });
  }

  try {
    await linkClubStrategyDocument(access.context.actor, access.context.actorUserId, {
      clubStrategyId, kind,
      documentId,
      workspaceDocumentVersionId,
    });
    return privateJson({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return privateJson({ error: "Forbidden" }, { status: 403 });
    }
    if (error instanceof Error && error.message === "STRATEGY_NOT_FOUND") {
      return privateJson({ error: "Strategie nicht gefunden." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "DOCUMENT_FORBIDDEN") {
      return privateJson({ error: "Dokument nicht verfügbar." }, { status: 403 });
    }
    return privateJson({ error: "Verknüpfung fehlgeschlagen." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const access = await authorize(true);
  if (!access.ok) return access.response;

  const referenceId = request.nextUrl.searchParams.get("referenceId")?.trim() ?? "";
  const clubStrategyId = request.nextUrl.searchParams.get("clubStrategyId")?.trim() ?? "";
  if (!referenceId || !clubStrategyId) {
    return privateJson({ error: "Strategie und Verknüpfung sind erforderlich." }, { status: 400 });
  }

  try {
    await unlinkClubStrategyDocument(access.context.actor, access.context.actorUserId, referenceId, clubStrategyId);
    return privateJson({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return privateJson({ error: "Forbidden" }, { status: 403 });
    }
    return privateJson({ error: "Entfernen fehlgeschlagen." }, { status: 500 });
  }
}