import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { PATCH as patchStrategy } from "@/app/api/club-development/club-strategy/route";
import { PATCH as patchGoal } from "@/app/api/targets/[id]/route";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { updateTask } from "@/lib/tasks/task-service";
import { loadTaskWorkspace } from "@/lib/tasks/workspace-service";
import * as taskServiceContext from "@/lib/tasks/server-context";
import { computeTargetDeliveryProgress } from "../vereinsentwicklung-workspace-progress";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";

const session = vi.hoisted(() => ({
  tenantId: "test-club",
  actorId: "synthetic-editor",
  allowed: true,
  impersonating: false,
  effectiveId: "synthetic-editor",
}));
const scope = vi.hoisted(() => ({ authorize: vi.fn() }));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;

vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));
vi.mock("@/auth", () => ({
  auth: async () => ({
    user: {
      id: session.actorId,
      activeTenantId: session.tenantId,
      isImpersonating: session.impersonating,
      effectiveUserId: session.effectiveId,
    },
  }),
}));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({
  requireStrategicApiContext: scope.authorize,
}));
vi.mock("@/lib/permissions/vereinsleitung-workspace-access", () => ({
  userHasVereinsleitungWorkspaceAccess: async () => session.allowed,
}));

const tenantId = "test-club";
const foreignTenant = "foreign-test-club";
const actorId = "synthetic-editor";
const taskId = "synthetic-task";
const goalId = "synthetic-goal";
const strategyId = "synthetic-strategy";
const taskContext = {
  tenantId, userId: actorId, permissionKeys: [PERMISSIONS.TASKS_VIEW, PERMISSIONS.TASKS_MANAGE],
};

function request(path: string, body: unknown) {
  return new NextRequest("http://localhost" + path, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

function editStrategy(body: unknown) {
  return patchStrategy(request("/api/club-development/club-strategy", body));
}

function editGoal(body: unknown, id = goalId) {
  return patchGoal(request("/api/targets/" + id, body), { params: Promise.resolve({ id }) });
}

beforeAll(async () => {
  fixture = await accessDatabase();
  const { db } = fixture;
  await db.tenant.createMany({ data: [
    { id: tenantId, key: tenantId, name: "Synthetic club" },
    { id: foreignTenant, key: foreignTenant, name: "Synthetic foreign club" },
  ] });
  await db.user.create({ data: {
    id: actorId, tenantId, firstName: "Synthetic", lastName: "Editor",
    email: "synthetic@example.invalid", passwordHash: "not-a-credential",
  } });
  await db.clubStrategy.createMany({ data: [
    { id: strategyId, tenantId, title: null, situationText: "Synthetic narrative", periodLabel: "2026/27" },
    { id: "foreign-strategy", tenantId: foreignTenant, title: null },
  ] });
  await db.target.createMany({ data: [
    { id: goalId, tenantId, title: "Existing goal", description: "Synthetic goal description", status: "PAUSED" },
    { id: "private-goal", tenantId, title: "Synthetic private title", visibilityScope: "PRIVATE" },
    { id: "foreign-goal", tenantId: foreignTenant, title: "Synthetic foreign title" },
  ] });
  await db.task.createMany({ data: [
    { id: taskId, tenantId, title: "Existing task", description: "Synthetic task description", priority: "HIGH", contextType: "TARGET", contextId: goalId },
    { id: "racing-task", tenantId, title: "Original" },
    { id: "foreign-task", tenantId: foreignTenant, title: "Original" },
  ] });
  await db.initiative.createMany({ data: [
    { id: "progress-initiative", tenantId, slug: "local-progress", title: "Synthetic initiative" },
    { id: "foreign-initiative", tenantId: foreignTenant, slug: "foreign-progress", title: "Synthetic foreign initiative" },
  ] });
  await db.initiativeTargetLink.createMany({ data: [
    { tenantId, initiativeId: "progress-initiative", targetId: goalId },
    { tenantId, initiativeId: "foreign-initiative", targetId: goalId },
  ] });
  await db.task.createMany({ data: [
    { id: "progress-done", contextId: goalId, status: "DONE", primaryInitiativeId: "progress-initiative" },
    { id: "progress-parent", contextId: goalId },
    { id: "progress-cancelled", contextId: goalId, status: "CANCELLED" },
    { id: "progress-hidden", contextId: goalId, status: "DONE", visibilityScope: "ASSIGNEES_ONLY" },
    { id: "progress-foreign", contextId: goalId, tenantId: foreignTenant, status: "DONE" },
    { id: "progress-initiative-task", contextId: "progress-initiative", contextType: "INITIATIVE", primaryInitiativeId: "progress-initiative" },
    { id: "bad-link-task", contextId: "foreign-initiative", contextType: "INITIATIVE" },
    { id: "task-on-private-goal", contextId: "private-goal" },
  ].map(row => ({ title: row.id, tenantId, contextType: "TARGET", ...row })) });
  await db.task.create({ data: {
    id: "progress-child", title: "Synthetic child task", tenantId, contextType: "TARGET", contextId: goalId,
    parentTaskId: "progress-parent", status: "DONE",
  } });
}, 45_000);

afterAll(async () => fixture?.close());

beforeEach(() => {
  Object.assign(session, { tenantId, actorId, allowed: true, impersonating: false, effectiveId: actorId });
  scope.authorize.mockClear().mockImplementation(async () => session.allowed ? {
    ok: true,
    context: {
      tenantId: session.tenantId, actorUserId: session.effectiveId,
      actor: { tenantId: session.tenantId, userId: session.effectiveId, permissionKeys: [PERMISSIONS.TARGETS_MANAGE],
        roleKeys: [], teamIds: [], orgUnitIds: [], personId: null },
    },
  } : { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
});

it("writes only the chosen strategy title against the exact previous stored value", async () => {
  const first = await editStrategy({ clubStrategyId: strategyId, before: null, title: "  New strategy  " });
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({ title: "New strategy" });
  expect((await editStrategy({ clubStrategyId: strategyId, before: null, title: "Stale editor" })).status).toBe(409);
  expect(await fixture.db.clubStrategy.findUnique({ where: { id: strategyId } })).toMatchObject({
    title: "New strategy", situationText: "Synthetic narrative", periodLabel: "2026/27", contentRevision: 2,
  });
  const audit = await fixture.db.auditLog.findMany({ where: { entityId: strategyId, tenantId } });
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ actorUserId: actorId, beforeJson: { title: null }, afterJson: { title: "New strategy" } });
  expect(JSON.stringify(audit)).not.toContain("Synthetic narrative");
});

it("denies stale rights, substituted identities, foreign rows and extra fields before any write", async () => {
  const valid = { clubStrategyId: strategyId, before: "New strategy", title: "Attempt" };
  session.allowed = false;
  expect((await editStrategy(valid)).status).toBe(403);
  session.allowed = true;
  session.impersonating = true;
  expect((await editStrategy(valid)).status).toBe(403);
  session.impersonating = false;
  session.effectiveId = "synthetic-other";
  expect((await editStrategy(valid)).status).toBe(403);
  session.effectiveId = actorId;
  expect((await editStrategy({ ...valid, clubStrategyId: "foreign-strategy" })).status).toBe(404);
  expect((await editStrategy({ ...valid, clubStrategyId: "" })).status).toBe(400);
  expect((await editStrategy({ ...valid, scopeOrgUnitId: "foreign" })).status).toBe(400);
  expect(await fixture.db.clubStrategy.count()).toBe(2);
  expect(await fixture.db.auditLog.findMany({ where: { entityId: "foreign-strategy" } })).toEqual([]);
});

it("reuses the exact goal field route and preserves description, status and visibility controls", async () => {
  const first = await editGoal({ field: "title", before: "Existing goal", value: "New goal" });
  expect(first.status).toBe(200);
  expect((await editGoal({ field: "title", before: "Existing goal", value: "Stale" })).status).toBe(409);
  for (const id of ["foreign-goal", "private-goal"]) {
    expect((await editGoal({ field: "title", before: "ignored", value: "Blocked" }, id)).status).toBe(404);
  }
  expect(await fixture.db.target.findUnique({ where: { id: goalId } })).toMatchObject({
    title: "New goal", description: "Synthetic goal description", status: "PAUSED",
  });
  expect(await fixture.db.auditLog.count({ where: { entityId: goalId, tenantId } })).toBe(1);
});

it("updates only the existing task title and rejects stale, unprivileged and cross-tenant submissions", async () => {
  const change = { title: "New task", expectedTitle: "Existing task" };
  expect(await updateTask(taskContext, taskId, change)).toMatchObject({ title: "New task" });
  await expect(updateTask(taskContext, taskId, change)).rejects.toThrow(/inzwischen geändert/);
  await expect(updateTask({ ...taskContext, permissionKeys: [PERMISSIONS.TASKS_VIEW] }, taskId, change)).rejects.toThrow();
  await expect(updateTask(taskContext, "foreign-task", { ...change, expectedTitle: "Original" })).rejects.toThrow();
  expect(await fixture.db.task.findUnique({ where: { id: taskId } })).toMatchObject({
    title: "New task", description: "Synthetic task description", priority: "HIGH",
    contextType: "TARGET", contextId: goalId, status: "OPEN",
  });
  expect(await fixture.db.auditLog.count({ where: { entityId: taskId, tenantId } })).toBe(1);
});

it("rejects a competing task title written between the application's read and write", async () => {
  const { db } = fixture;
  const original = db.$transaction.bind(db);
  const transaction = vi.spyOn(db, "$transaction").mockImplementationOnce(async (run, settings) => {
    await db.task.update({ where: { id: "racing-task" }, data: { title: "Concurrent title" } });
    return original(run, settings);
  });
  try {
    await expect(updateTask(taskContext, "racing-task", {
      title: "Stale title", expectedTitle: "Original",
    })).rejects.toThrow(/inzwischen geändert/);
  } finally {
    transaction.mockRestore();
  }
  expect(await db.task.findUnique({ where: { id: "racing-task" } })).toMatchObject({ title: "Concurrent title" });
  expect(await db.auditLog.count({ where: { entityId: "racing-task" } })).toBe(0);
});


it("shows the same distinct visible goal task progress in Task detail and refreshes it after a status change", async () => {
  const ctx = { ...taskContext, permissionKeys: [...taskContext.permissionKeys, PERMISSIONS.TARGETS_VIEW] };
  const load = () => loadTaskWorkspace(ctx, taskId, "de-CH", "Europe/Zurich");
  const first = await load();
  expect(first.context).toMatchObject({ href: "/vereinsleitung/targets/" + goalId });
  expect(first.goalTaskCount).toEqual({ completed: 2, total: 4 });
  const scopedActor = { tenantId, userId: actorId, permissionKeys: ctx.permissionKeys,
    roleKeys: [], teamIds: [], orgUnitIds: [], personId: null } as ActorContext;
  const contextSpy = vi.spyOn(taskServiceContext, "buildTaskServiceContextForActor").mockResolvedValue(ctx);
  try {
    const goal = await computeTargetDeliveryProgress(scopedActor, goalId);
    expect(first.goalTaskCount).toEqual({ completed: goal.completedCount, total: goal.totalCount });
  } finally {
    contextSpy.mockRestore();
  }

  await fixture.db.task.update({ where: { id: "progress-initiative-task" }, data: { status: "DONE" } });
  try {
    expect((await load()).goalTaskCount).toEqual({ completed: 3, total: 4 });
  } finally {
    await fixture.db.task.update({ where: { id: "progress-initiative-task" }, data: { status: "OPEN" } });
  }
});

it("withholds progress without both goal visibility and Vereinsleitung access", async () => {
  const ctx = { ...taskContext, permissionKeys: [...taskContext.permissionKeys, PERMISSIONS.TARGETS_VIEW] };
  const read = (actor: typeof ctx, id = taskId) => loadTaskWorkspace(actor, id, "de-CH", "Europe/Zurich");
  const linkReads = vi.spyOn(fixture.db.initiativeTargetLink, "findMany");
  try {
    expect((await read(taskContext)).goalTaskCount).toBeUndefined();
    expect((await read(ctx, "task-on-private-goal")).goalTaskCount).toBeUndefined();
    session.allowed = false;
    expect((await read(ctx)).goalTaskCount).toBeUndefined();
    expect(linkReads).not.toHaveBeenCalled();
  } finally {
    linkReads.mockRestore();
  }
});
