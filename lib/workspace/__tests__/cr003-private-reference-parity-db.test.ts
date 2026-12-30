import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const f = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn(), context: vi.fn(), download: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return f.db; } }));
vi.mock("@/auth", () => ({ auth: f.auth }));
vi.mock("next/cache", async importOriginal => ({ ...await importOriginal<typeof import("next/cache")>(), revalidatePath: vi.fn() }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: f.context }));
vi.mock("@/lib/workspace/storage/workspace-storage-provider-registry", () => ({
  getWorkspaceStorageProvider: () => ({ download: f.download }),
}));

import { GET as getTaskReference } from "@/app/api/tasks/[taskId]/document-references/route";
import { GET as getStrategyReference, POST as postStrategyReference, DELETE as deleteStrategyReference } from "@/app/api/club-development/club-strategy/document-references/route";
import { GET as getGoalReference, POST as postGoalReference, DELETE as deleteGoalReference } from "@/app/api/targets/[id]/documents/route";
import {
  searchTaskDocumentLinkCandidatesAction, listTaskDocumentVersionsForLinkAction,
  linkTaskDocumentAction, unlinkTaskDocumentReferenceAction, unlinkTaskDocumentAction,
} from "@/app/(admin)/dashboard/aufgaben/actions";
import { linkTaskDocument, unlinkTaskDocumentReference } from "@/lib/tasks/task-document-reference-service";
import { loadClubStrategyAuthoring, linkClubStrategyDocument, unlinkClubStrategyDocument } from "@/lib/club-development/club-strategy-service";
import { createTargetDocumentScope, linkTargetDocumentVersion, unlinkTargetDocumentReference } from "@/lib/targets/target-document-references";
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
const ctx = { tenantId, userId, permissionKeys, roleKeys: ["cr003-test-role"], orgUnitIds: [], targetGroupIds: [] };
const authUser = { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId };
const taskId = "cr003-task";
const strategyId = "cr003-strategy";
const goalId = "cr003-goal";
const foreignMemberId = "cr003-foreign-member";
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
  await db.tenantMembership.createMany({ data: [{ id: membershipId, tenantId, userId }, { id: foreignMemberId, tenantId: foreign, userId }] });
  await db.person.createMany({ data: [
    { id: personId, tenantId, userId, firstName: "Synthetic", lastName: "Reader" },
    { id: otherPersonId, tenantId, firstName: "Synthetic", lastName: "Other" },
  ] });
  const role = await db.role.create({ data: { key: "cr003-test-role", name: "Fixture role", scope: "TENANT", tenantId, canAccessVereinsleitung: true } });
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
  await db.target.create({ data: { id: goalId, tenantId, title: "Fixture goal", status: "ACTIVE" } });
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
const goalParams = { params: Promise.resolve({ id: goalId }) };
const goalURL = "http://localhost/api/targets/" + goalId + "/documents";
const goal = (suffix = "") => getGoalReference(new Request(goalURL + suffix), goalParams);
const goalLink = () => postGoalReference(new Request(goalURL, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ versionId: cleanId }),
}), goalParams);
const goalUnlink = (ref: string) => deleteGoalReference(new Request(goalURL + "?reference=" + ref, { method: "DELETE" }), goalParams);
const strategyURL = "http://localhost/api/club-development/club-strategy/document-references";
const strategySearch = () => getStrategyReference(new NextRequest(strategyURL + "?mode=search&q=Fixture"));
const strategyVersions = () => getStrategyReference(new NextRequest(strategyURL + "?mode=versions&documentId=" + docId));
const strategyLink = () => postStrategyReference(new NextRequest(strategyURL, {
  method: "POST", body: JSON.stringify({ clubStrategyId: strategyId, documentId: docId, workspaceDocumentVersionId: cleanId, kind: "SUPPORTING" }),
}));
const strategyUnlink = () => deleteStrategyReference(new NextRequest(strategyURL + "?clubStrategyId=" + strategyId + "&referenceId=" + strategyRef, { method: "DELETE" }));
const taskSearch = () => searchTaskDocumentLinkCandidatesAction(taskId, "Fixture");
const taskVersions = () => listTaskDocumentVersionsForLinkAction(taskId, docId);
const taskLink = () => linkTaskDocumentAction(taskId, { documentId: docId, workspaceDocumentVersionId: cleanId });
const taskUnlink = () => unlinkTaskDocumentReferenceAction(taskId, taskRef);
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

  it("does not disclose private strategy references to an explicitly invalid session", async () => {
    const exactMembership = { tenantId, userId, membershipId };
    const staleMembership = { tenantId, userId, membershipId: foreignMemberId };
    const authoring = await loadClubStrategyAuthoring(ctx, userId, strategyId, exactMembership);
    expect(authoring?.documentReferences).toMatchObject([{ referenceId: strategyRef, presentation: { accessible: true } }]);
    for (const scope of [null, staleMembership]) {
      const result = await loadClubStrategyAuthoring(ctx, userId, strategyId, scope);
      expect(result?.id).toBe(strategyId);
      expect(result?.documentReferences).toEqual([]);
    }
  });

  it("does not emit bytes when exact membership is revoked during storage delivery", async () => {
    f.download.mockImplementationOnce(async () => {
      await db.tenantMembership.update({ where: { id: membershipId }, data: { isActive: false } });
      return { ok: true, stream: new Blob(["private"]).stream(), sizeBytes: 7, filename: "fixture.txt", contentType: "text/plain", contentDisposition: "attachment", etag: null };
    });
    try {
      const response = await task();
      expect(response.status).toBe(404);
      expect(await response.text()).not.toContain("private");
    } finally {
      await db.tenantMembership.update({ where: { id: membershipId }, data: { isActive: true } });
    }
  });

  it("uses the real task action boundaries and goal handlers with the exact own-club membership", async () => {
    expect(await taskSearch()).toMatchObject({ ok: true, options: [{ id: docId }] });
    expect(await taskVersions()).toMatchObject({ ok: true, versions: [{ id: cleanId }] });
    expect(await taskLink()).toEqual({ ok: true });
    expect((await strategySearch()).status).toBe(200);
    expect((await strategyVersions()).status).toBe(200);
    expect((await strategyLink()).status).toBe(200);
    const linkedGoal = await goalLink();
    expect(linkedGoal.status).toBe(200);
    const listedGoal = await goal();
    expect(listedGoal.status).toBe(200);
    const body = await listedGoal.json();
    expect(body.items).toEqual([{ id: expect.any(String), title: "Fixture " + docId, version: 1 }]);
    const ref = body.items[0].id;
    f.download.mockClear();
    const download = await goal("?reference=" + ref);
    expect(download.status).toBe(200);
    expect(await download.text()).toBe("x");
    expect(f.download).toHaveBeenCalledWith(expect.objectContaining({ storageReference: "fixture-clean" }));
  });

  it("rejects a substituted session membership at the transactional write boundary even for a permitted actor", async () => {
    const staleMembership = { tenantId, userId, membershipId: foreignMemberId };
    const taskCtx = (await buildTaskServiceContextForActor(userId, tenantId))!;
    await expect(linkTaskDocument(taskCtx, taskId, { documentId: docId, workspaceDocumentVersionId: cleanId }, staleMembership)).rejects.toThrow();
    await expect(unlinkTaskDocumentReference(taskCtx, taskId, taskRef, staleMembership)).rejects.toThrow();
    await expect(linkClubStrategyDocument(ctx, userId, {
      clubStrategyId: strategyId, kind: "SUPPORTING", documentId: docId, workspaceDocumentVersionId: cleanId,
    }, staleMembership)).rejects.toThrow("FORBIDDEN");
    await expect(unlinkClubStrategyDocument(ctx, userId, strategyRef, strategyId, staleMembership)).rejects.toThrow("FORBIDDEN");
    const scope = await createTargetDocumentScope({ tenantId, actorUserId: userId, actor: ctx });
    expect(await linkTargetDocumentVersion(scope, goalId, cleanId, staleMembership)).toBe(false);
    const goalRef = (await db.targetDocumentReference.findFirstOrThrow({ where: { targetId: goalId } })).id;
    expect(await unlinkTargetDocumentReference(scope, goalId, goalRef, staleMembership)).toBe(false);
    expect(await db.taskDocumentReference.count({ where: { taskId } })).toBe(1);
    expect(await db.clubStrategyDocumentReference.count({ where: { clubStrategyId: strategyId } })).toBe(1);
    expect(await db.targetDocumentReference.count({ where: { targetId: goalId } })).toBe(1);
  });

  it("denies foreign, missing and impersonated exact memberships without changing linked records", async () => {
    const goalRef = (await db.targetDocumentReference.findFirstOrThrow({ where: { targetId: goalId } })).id;
    f.download.mockClear();
    for (const user of [
      { ...authUser, activeMembershipId: foreignMemberId },
      { ...authUser, activeMembershipId: null },
      { ...authUser, isImpersonating: true },
      { ...authUser, effectiveUserId: "foreign-identity" },
    ]) {
      f.auth.mockResolvedValue({ user });
      for (const response of [
        await strategySearch(), await strategyVersions(), await strategyLink(), await strategyUnlink(),
        await goal(), await goal("?q=Fixture"), await goalLink(), await goal("?reference=" + goalRef), await goalUnlink(goalRef),
      ]) {
        expect(response.status).toBe(403);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
      }
      for (const result of [
        await taskSearch(), await taskVersions(), await taskLink(), await taskUnlink(),
        await unlinkTaskDocumentAction(taskId, docId),
      ]) expect(result.ok).toBe(false);
    }
    f.auth.mockResolvedValue({ user: authUser });
    await db.tenantMembership.update({ where: { id: membershipId }, data: { isActive: false } });
    expect((await goal()).status).toBe(403);
    expect((await strategySearch()).status).toBe(403);
    expect((await taskSearch()).ok).toBe(false);
    expect((await taskUnlink()).ok).toBe(false);
    await db.tenantMembership.update({ where: { id: membershipId }, data: { isActive: true } });
    expect(f.download).not.toHaveBeenCalled();
    expect(await db.taskDocumentReference.count({ where: { taskId } })).toBe(1);
    expect(await db.clubStrategyDocumentReference.count({ where: { clubStrategyId: strategyId } })).toBe(1);
    expect(await db.targetDocumentReference.count({ where: { targetId: goalId } })).toBe(1);
    expect(await taskUnlink()).toEqual({ ok: true });
    expect((await strategyUnlink()).status).toBe(200);
    expect((await goalUnlink("unknown-ref")).status).toBe(404);
    expect((await goalUnlink(goalRef)).status).toBe(200);
    expect(await db.targetDocumentReference.count({ where: { targetId: goalId } })).toBe(0);
    expect((await goal("?reference=" + goalRef)).status).toBe(404);
    expect(await db.taskDocumentReference.count({ where: { taskId } })).toBe(0);
    expect(await db.clubStrategyDocumentReference.count({ where: { clubStrategyId: strategyId } })).toBe(0);
    expect(await db.workspaceDocumentVersion.count({ where: { id: cleanId } })).toBe(1);
  });

});
