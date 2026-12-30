import "server-only";

import { Prisma } from "@prisma/client";

import { closedStrategyLink } from "@/lib/club-development/archive-scope";
import { bindDevelopmentActor } from "@/lib/club-development/history-actor";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import type { StrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { resolveWorkspaceActorFromSessionUser } from "@/lib/workspace/access/actor-context";
import { buildWorkspaceReadWhere } from "@/lib/workspace/access/query-predicate";

const PAGE_SIZE = 20;

export async function createTargetDocumentScope(context: StrategicApiContext) {
  const workspaceActor = await resolveWorkspaceActorFromSessionUser({
    tenantId: context.tenantId,
    userId: context.actorUserId,
    permissionKeys: context.actor.permissionKeys,
  });
  const { documentWhere } = await buildWorkspaceReadWhere(workspaceActor);
  return {
    tenantId: context.tenantId,
    actorUserId: context.actorUserId,
    documentWhere,
    eligibleVersion: {
      tenantId: context.tenantId,
      malwareScan: { is: { tenantId: context.tenantId, state: "CLEAN" } },
      document: { is: documentWhere },
    } satisfies Prisma.WorkspaceDocumentVersionWhereInput,
  };
}

type Scope = Awaited<ReturnType<typeof createTargetDocumentScope>>;

const versionPresentation = {
  versionNumber: true,
  document: { select: { name: true } },
} satisfies Prisma.WorkspaceDocumentVersionSelect;

export async function listTargetDocuments(scope: Scope, targetId: string, offset: number) {
  const rows = await prisma.targetDocumentReference.findMany({
    where: { tenantId: scope.tenantId, targetId, workspaceDocumentVersion: scope.eligibleVersion },
    select: { id: true, workspaceDocumentVersion: { select: versionPresentation } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: offset,
    take: PAGE_SIZE + 1,
  });
  return {
    items: rows.slice(0, PAGE_SIZE).map(({ id, workspaceDocumentVersion }) => ({
      id, title: workspaceDocumentVersion.document.name, version: workspaceDocumentVersion.versionNumber,
    })),
    more: rows.length > PAGE_SIZE,
  };
}

export async function searchTargetDocumentOptions(scope: Scope, query: string) {
  const rows = await prisma.workspaceDocument.findMany({
    where: {
      ...scope.documentWhere,
      name: { contains: query, mode: "insensitive" },
      currentVersion: { is: scope.eligibleVersion },
    },
    select: {
      id: true, name: true,
      currentVersion: { select: { id: true, documentId: true, versionNumber: true } },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: PAGE_SIZE + 1,
  });
  return {
    items: rows.slice(0, PAGE_SIZE).flatMap(({ id, name, currentVersion }) =>
      currentVersion?.documentId === id
        ? [{ id: currentVersion.id, title: name, version: currentVersion.versionNumber }]
        : []),
    more: rows.length > PAGE_SIZE,
  };
}

export async function findTargetDownloadVersion(scope: Scope, targetId: string, referenceId: string) {
  const reference = await prisma.targetDocumentReference.findFirst({
    where: { id: referenceId, tenantId: scope.tenantId, targetId, workspaceDocumentVersion: scope.eligibleVersion },
    select: { workspaceDocumentVersion: { select: { id: true, documentId: true } } },
  });
  return reference?.workspaceDocumentVersion ?? null;
}

// Keep authorised reads available after closure. Check the goal and all of
// its strategies before exposing the picker and again at write time. A
// duplicate reference otherwise skips the database INSERT trigger entirely.
export async function canLinkTargetDocuments(
  tenantId: string,
  targetId: string,
  db: Pick<Prisma.TransactionClient, "target"> = prisma,
): Promise<boolean> {
  const target = await db.target.findFirst({
    where: {
      id: targetId,
      tenantId,
      status: { not: "COMPLETED" },
      clubStrategyFocusLinks: {
        none: closedStrategyLink(tenantId),
      },
    },
    select: { id: true },
  });
  return target !== null;
}

export async function linkTargetDocumentVersion(scope: Scope, targetId: string, versionId: string, membership?: OwnAccountMembershipScope) {
  return prisma.$transaction(async tx => {
    if (!await canLinkTargetDocuments(scope.tenantId, targetId, tx)) return false;
    const version = await tx.workspaceDocumentVersion.findFirst({
      where: { ...scope.eligibleVersion, id: versionId },
      select: { id: true },
    });
    if (!version) return false;
    if (membership && (membership.userId !== scope.actorUserId || membership.tenantId !== scope.tenantId ||
      !await isOwnAccountMembershipActive(tx, membership))) return false;

    await bindDevelopmentActor(tx, scope.actorUserId);
    const { count } = await tx.targetDocumentReference.createMany({
      data: { tenantId: scope.tenantId, targetId, workspaceDocumentVersionId: version.id },
      skipDuplicates: true,
    });
    if (count > 0) {
      await writeAuditRecord(tx, {
        tenantId: scope.tenantId,
        actorUserId: scope.actorUserId,
        moduleKey: "targets",
        entityType: "Target",
        entityId: targetId,
        action: "TARGET_DOCUMENT_LINKED",
        workspaceDocumentVersionId: version.id,
      });
    }
    return true;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/** Remove only the link; the underlying Workspace version and file remain intact.
 * Closed records, stale memberships and guessed/cross-goal references fail closed. */
export async function unlinkTargetDocumentReference(scope: Scope, targetId: string, referenceId: string, membership: OwnAccountMembershipScope) {
  return prisma.$transaction(async tx => {
    if (membership.userId !== scope.actorUserId || membership.tenantId !== scope.tenantId ||
        !await isOwnAccountMembershipActive(tx, membership) ||
        !await canLinkTargetDocuments(scope.tenantId, targetId, tx)) return false;
    const where = { id: referenceId, targetId, tenantId: scope.tenantId, workspaceDocumentVersion: scope.eligibleVersion };
    const reference = await tx.targetDocumentReference.findFirst({ where, select: { workspaceDocumentVersionId: true } });
    if (!reference) return false;
    await bindDevelopmentActor(tx, scope.actorUserId);
    const { count } = await tx.targetDocumentReference.deleteMany({ where });
    if (count !== 1) return false;
    await writeAuditRecord(tx, {
      tenantId: scope.tenantId, actorUserId: scope.actorUserId,
      moduleKey: "targets", entityType: "Target", entityId: targetId,
      action: "TARGET_DOCUMENT_UNLINKED", workspaceDocumentVersionId: reference.workspaceDocumentVersionId,
    });
    return true;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
