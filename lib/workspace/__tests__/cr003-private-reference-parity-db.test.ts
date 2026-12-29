import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const f = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn(), context: vi.fn(), download: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return f.db; } }));
vi.mock("@/auth", () => ({ auth: f.auth }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: f.context }));
vi.mock("@/lib/workspace/storage/workspace-storage-provider-registry", () => ({
  getWorkspaceStorageProvider: () => ({ download: f.download }),
}));

import { GET as getTaskReference } from "@/app/api/tasks/[taskId]/document-references/route";
import { GET as getStrategyReference } from "@/app/api/club-development/club-strategy/document-references/route";
import { linkTaskDocument } from "@/lib/tasks/task-document-reference-service";
import { linkClubStrategyDocument } from "@/lib/club-development/club-strategy-service";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { listAuthorizedWorkspaceDocumentVersions, resolveWorkspaceDocumentVersionForLink } from "../reference/workspace-version-link-validation";
import { searchWorkspaceDocumentsForTaskLink } from "../document-access";

const tenantId = "cr003-club";
const foreign = "cr003-foreign";
const userId = "cr003-reader";
const membershipId = "cr003-member";
const personId = "cr003-person";
const otherPersonId = "cr003-other";
const permissionKeys = [PERMISSIONS.WORKSPACE_VIEW, PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE,
  PERMISSIONS.TASKS_VIEW, PERMISSIONS.TASKS_CREATE, PERMISSIONS.TASKS_MANAGE];
const ctx = { tenantId, userId, permissionKeys };
const authUser = { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId };
const taskId = "cr003-task";
const strategyId = "cr003-strategy";
const docId = "cr003-doc";
const cleanId = "cr003-clean";
const nextId = "cr003-next";
const blockedId = "cr003-blocked";
const docFields = { filename: "fixture.txt", mimeType: "text/plain", sizeBytes: 1, storageKey: "fixture-clean" };
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
let db: PrismaClient;
let taskRef: string;
let strategyRef: string;

beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  db = fixture.db;
  f.db = db;
  f.auth.mockResolvedValue({ user: authUser });
  f.context.mockResolvedValue({ ok: true, context: { tenantId, actorUserId: userId, actor: ctx } });
  await db.tenant.createMany({ data: [tenantId, foreign].map(id => ({ id, key: id, name: "Synthetic club" })) });
  await db.user.create({ data: { id: userId, email: userId + "@fixture.invalid", firstName: "Synthetic", lastName: "Reader", passwordHash: "fixture" } });
  await db.tenantMembership.create({ data: { id: membershipId, tenantId, userId } });
  await db.person.createMany({ data: [
    { id: personId, tenantId, userId, firstName: "Synthetic", lastName: "Reader" },
    { id: otherPersonId, tenantId, firstName: "Synthetic", lastName: "Other" },
  ] });
  const role = await db.role.create({ data: { key: "cr003-test-role", name: "Fixture role", scope: "TENANT", tenantId } });
  for (const key of permissionKeys) {
    const permission = await db.permission.upsert({ where: { key }, update: {}, create: { key, name: key, module: "TASKS", scope: "TENANT" } });
    await db.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
  }
  await db.userRole.create({ data: { userId, tenantId, roleId: role.id } });
  await db.workspaceDocument.createMany({ data: [docId, blockedId].map(id => ({
    id, tenantId, name: "Fixture " + id, accessInheritanceMode: "EXPLICIT" as const,
  })) });
  await db.workspaceAccessGrant.createMany({ data: [docId, blockedId].map(documentId => ({
    tenantId, documentId, personId, accessLevel: "VIEW" as const, subjectType: "PERSON" as const, resourceType: "DOCUMENT" as const,
  })) });
  await db.workspaceDocumentVersion.createMany({ data: [
    { ...docFields, id: cleanId, tenantId, documentId: docId, versionNumber: 1 },
    { ...docFields, id: nextId, tenantId, documentId: docId, versionNumber: 2, storageKey: "fixture-next" },
    { ...docFields, id: blockedId + "-v", tenantId, documentId: blockedId, versionNumber: 1 },
  ] });
  await db.workspaceDocument.update({ where: { id: docId }, data: { currentVersionId: nextId } });
  await db.workspaceDocument.update({ where: { id: blockedId }, data: { currentVersionId: blockedId + "-v" } });
  await db.workspaceDocumentVersionScan.createMany({ data: [
    { tenantId, workspaceDocumentVersionId: cleanId, state: "CLEAN" },
    { tenantId, workspaceDocumentVersionId: nextId, state: "PENDING" },
  ] });
  await db.task.createMany({ data: [
    { id: taskId, tenantId, title: "Fixture task", createdByUserId: userId },
    { id: "cr003-sibling", tenantId, title: "Other task", createdByUserId: userId },
    { id: "cr003-foreign-task", tenantId: foreign, title: "Foreign task" },
  ] });
  await db.clubStrategy.createMany({ data: [
    { id: strategyId, tenantId, title: "Fixture strategy" },
    { id: "cr003-other-strategy", tenantId, title: "Other strategy" },
    { id: "cr003-foreign-strategy", tenantId: foreign, title: "Foreign strategy" },
  ] });
  const taskCtx = await buildTaskServiceContextForActor(userId, tenantId);
  if (!taskCtx) throw new Error("Fixture task context missing");
  await linkTaskDocument(taskCtx, taskId, { documentId: docId, workspaceDocumentVersionId: cleanId });
  await linkClubStrategyDocument(ctx as Parameters<typeof linkClubStrategyDocument>[0], userId, {
    clubStrategyId: strategyId, kind: "SUPPORTING", documentId: docId, workspaceDocumentVersionId: cleanId,
  });
  taskRef = (await db.taskDocumentReference.findFirstOrThrow({ where: { taskId } })).id;
  strategyRef = (await db.clubStrategyDocumentReference.findFirstOrThrow({ where: { clubStrategyId: strategyId } })).id;
}, 120_000);
afterAll(async () => { if (fixture) await fixture.close(); });

const task = (parent = taskId, ref = taskRef, suffix = "") =>
  getTaskReference(new Request("http://localhost/api/tasks/" + parent + "/document-references?reference=" + ref + suffix), { params: Promise.resolve({ taskId: parent }) });
const strategy = (parent = strategyId, ref = strategyRef, suffix = "") =>
  getStrategyReference(new NextRequest("http://localhost/api/club-development/club-strategy/document-references?mode=download&clubStrategyId=" + parent + "&referenceId=" + ref + suffix));
const cleanScan = { workspaceDocumentVersionId: cleanId };
const strict = { requireCleanScan: true } as const;

describe("CR003 private strategy and task references with migrated local database", () => {
  it("permits only positively clean selected versions, without changing ordinary Workspace", async () => {
    expect(fixture.applied).toBeGreaterThan(300);
    expect(await listAuthorizedWorkspaceDocumentVersions(ctx, docId)).toMatchObject({ currentVersionId: nextId, versions: [{ id: nextId }, { id: cleanId }] });
    expect(await listAuthorizedWorkspaceDocumentVersions(ctx, docId, strict)).toMatchObject({ currentVersionId: null, versions: [{ id: cleanId }] });
    expect(await searchWorkspaceDocumentsForTaskLink(ctx, "Fixture", 20, strict)).toMatchObject([{ id: docId }]);
    await expect(resolveWorkspaceDocumentVersionForLink(ctx, { documentId: docId, workspaceDocumentVersionId: nextId }, strict)).rejects.toThrow();
    await expect(resolveWorkspaceDocumentVersionForLink(ctx, { documentId: blockedId }, strict)).rejects.toThrow();
    const taskCtx = (await buildTaskServiceContextForActor(userId, tenantId))!;
    await expect(linkTaskDocument(taskCtx, taskId, { documentId: docId, workspaceDocumentVersionId: nextId })).rejects.toThrow();
    await expect(linkClubStrategyDocument(ctx as Parameters<typeof linkClubStrategyDocument>[0], userId, {
      clubStrategyId: strategyId, kind: "SUPPORTING", documentId: docId, workspaceDocumentVersionId: nextId,
    })).rejects.toThrow("DOCUMENT_FORBIDDEN");
  });

  it("downloads the exact historical version through both parent-bound endpoints", async () => {
    f.download.mockImplementation(async () => ({ ok: true, stream: new Blob(["x"]).stream(), sizeBytes: 1, filename: "fixture.txt", contentType: "text/plain", contentDisposition: "attachment", etag: null }));
    for (const response of [await task(), await strategy()]) {
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("content-type")).toBe("application/octet-stream");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("content-disposition")).toContain("attachment");
      expect(await response.text()).toBe("x");
    }
    expect(f.download).toHaveBeenCalledTimes(2);
    expect(f.download).toHaveBeenCalledWith(expect.objectContaining({ storageReference: "fixture-clean" }));
  });

  it("masks mismatched parents, guessed references, query tampering, rescans and revoked access", async () => {
    f.download.mockClear();
    for (const response of [await task("cr003-sibling"), await task("cr003-foreign-task"),
      await strategy("cr003-other-strategy"), await strategy("cr003-foreign-strategy"),
      await task(taskId, "unknown"), await strategy(strategyId, "unknown"),
      await task(taskId, taskRef, "&versionId=" + nextId), await strategy(strategyId, strategyRef, "&versionId=" + nextId)]) {
      expect([400, 404]).toContain(response.status);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    await db.workspaceDocumentVersionScan.update({ where: cleanScan, data: { state: "PENDING" } });
    expect((await task()).status).toBe(404);
    expect((await strategy()).status).toBe(404);
    await db.workspaceDocumentVersionScan.update({ where: cleanScan, data: { state: "CLEAN" } });
    await db.workspaceAccessGrant.updateMany({ where: { tenantId, documentId: docId, personId }, data: { personId: otherPersonId } });
    expect((await task()).status).toBe(404);
    expect((await strategy()).status).toBe(404);
    await db.workspaceAccessGrant.updateMany({ where: { tenantId, documentId: docId, personId: otherPersonId }, data: { personId } });
    await db.tenantMembership.update({ where: { id: membershipId }, data: { isActive: false } });
    expect((await task()).status).toBe(403);
    expect((await strategy()).status).toBe(403);
    await db.tenantMembership.update({ where: { id: membershipId }, data: { isActive: true } });
    expect(f.download).not.toHaveBeenCalled();
    expect(await db.taskDocumentReference.count({ where: { taskId } })).toBe(1);
    expect(await db.clubStrategyDocumentReference.count({ where: { clubStrategyId: strategyId } })).toBe(1);
  });
});
