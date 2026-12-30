import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive } from "@/lib/auth/active-tenant-membership";
import { resolvePrivateReferenceMembership } from "@/lib/workspace/reference/private-reference-session";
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
      !hasWorkspaceTenantViewCapability(actor.permissionKeys) ||
      (write && !actor.permissionKeys.includes(PERMISSIONS.TARGETS_MANAGE))) return denied();
  const membership = await resolvePrivateReferenceMembership({ userId: actorUserId, tenantId });
  if (!membership) return denied();
  return { ...access, membership };
}

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("mode");
  let access: Awaited<ReturnType<typeof authorize>>;
  try { access = await authorize(mode === "search" || mode === "versions"); } catch { return privateReferenceUnavailable(503); }
  if (!access.ok) return access.response;
  if (mode === "download") {
    const clubStrategyId = request.nextUrl.searchParams.get("clubStrategyId");
    const referenceId = request.nextUrl.searchParams.get("referenceId");
    if (request.nextUrl.searchParams.size !== 3 || !validPrivateReferenceId(clubStrategyId) ||
      !validPrivateReferenceId(referenceId)) return privateReferenceUnavailable(400);
    try {
      const version = await findStrategyDocumentReferenceForDownload(
        access.context.actor, access.membership.userId, clubStrategyId, referenceId,
      );
      return await deliverCleanPrivateReference(access.membership, version);
    } catch {
      return privateReferenceUnavailable(503);
    }
  }
  if (mode === "search") {
    const q = request.nextUrl.searchParams.get("q") ?? "";
    try {
      const options = await searchClubStrategyDocumentCandidates(
        access.context.actor,
        access.context.actorUserId,
        q,
      );
      return await isOwnAccountMembershipActive(prisma, access.membership)
        ? privateJson({ options }) : privateReferenceUnavailable(403);
    } catch {
      return privateReferenceUnavailable(503);
    }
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
      return await isOwnAccountMembershipActive(prisma, access.membership)
        ? privateJson(versions) : privateReferenceUnavailable(403);
    } catch {
      return privateJson({ error: "Forbidden" }, { status: 403 });
    }
  }

  return privateJson({ error: "Unknown mode" }, { status: 400 });
}

export async function POST(request: NextRequest) {
  let access: Awaited<ReturnType<typeof authorize>>;
  try { access = await authorize(true); } catch { return privateReferenceUnavailable(503); }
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
    if (!await isOwnAccountMembershipActive(prisma, access.membership)) return privateReferenceUnavailable(403);
    await linkClubStrategyDocument(access.context.actor, access.context.actorUserId, {
      clubStrategyId, kind,
      documentId,
      workspaceDocumentVersionId,
    }, access.membership);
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
  let access: Awaited<ReturnType<typeof authorize>>;
  try { access = await authorize(true); } catch { return privateReferenceUnavailable(503); }
  if (!access.ok) return access.response;

  const referenceId = request.nextUrl.searchParams.get("referenceId")?.trim() ?? "";
  const clubStrategyId = request.nextUrl.searchParams.get("clubStrategyId")?.trim() ?? "";
  if (!referenceId || !clubStrategyId) {
    return privateJson({ error: "Strategie und Verknüpfung sind erforderlich." }, { status: 400 });
  }

  try {
    if (!await isOwnAccountMembershipActive(prisma, access.membership)) return privateReferenceUnavailable(403);
    await unlinkClubStrategyDocument(access.context.actor, access.context.actorUserId, referenceId, clubStrategyId, access.membership);
    return privateJson({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return privateJson({ error: "Forbidden" }, { status: 403 });
    }
    return privateJson({ error: "Entfernen fehlgeschlagen." }, { status: 500 });
  }
}