import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null, session: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Disposable database not ready");
    return holder.db;
  },
}));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: holder.session }));
const invalidation = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/dashboard/read-model/invalidate", () => ({ notifyPersonalDashboardDomainMutation: invalidation }));

import { loadLivePersonalTaskSnapshot } from "../live-personal-task-snapshot";
import { countMyOpenTasks, completeConfirmedAssignedTask } from "@/lib/tasks/task-service";
import { readNativeAssignedTasks } from "@/lib/mobile/native-assigned-tasks";

let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId = "cr083-alpha";
const userId = "cr083-reader";
const memberId = "cr083-membership";
const foreignTenant = "cr083-beta";
const otherUser = "cr083-other";
const input = { tenantId, userId, fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, now: new Date("2026-12-29T12:00:00Z") };

beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  const db = fixture.db;
  holder.db = db;
  await db.tenant.createMany({ data: [tenantId, foreignTenant].map(id => ({ id, key: id, name: "Synthetic" })) });
  await db.user.createMany({ data: [userId, otherUser].map(id => ({
    id, email: id+"@fixture.invalid", firstName: "Synthetic", lastName: "User", passwordHash: "not-a-login",
  })) });
  await db.tenantMembership.create({ data: { id: memberId, tenantId, userId } });
  const permission = await db.permission.upsert({
    where: { key: PERMISSIONS.TASKS_VIEW },
    update: {},
    create: { key: PERMISSIONS.TASKS_VIEW, name: "Task view", module: "TASKS", scope: "TENANT" },
  });
  const role = await db.role.create({ data: { key: "cr083-role", name: "Task reader", scope: "TENANT", tenantId } });
  await db.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
  await db.userRole.create({ data: { userId, tenantId, roleId: role.id } });
  holder.session.mockResolvedValue({ user: { id: userId, activeTenantId: tenantId, activeMembershipId: memberId } });

  await db.task.createMany({ data: [
    { id: "cr083-urgent", tenantId, title: "Overdue", dueAt: new Date("2026-12-01"), status: "IN_PROGRESS" },
    { id: "cr083-new", tenantId, title: "New without deadline" },
    { id: "cr083-today", tenantId, title: "Today", dueAt: new Date("2026-12-29") },
    { id: "cr083-done", tenantId, title: "Completed", status: "DONE", dueAt: new Date("2026-12-01") },
    { id: "cr083-other-task", tenantId, title: "Another account", dueAt: new Date("2026-12-01") },
    { id: "cr083-foreign-task", tenantId: foreignTenant, title: "Foreign tenant", dueAt: new Date("2026-12-01") },
    { id: "cr083-malformed", tenantId, title: "Malformed assignment", dueAt: new Date("2026-12-01") },
  ] });
  await db.taskAssignee.createMany({ data: [
    { tenantId, userId, taskId: "cr083-urgent" },
    { tenantId, userId, taskId: "cr083-done" },
    { tenantId, userId: otherUser, taskId: "cr083-other-task" },
    { tenantId: foreignTenant, userId, taskId: "cr083-foreign-task" },
    { tenantId: foreignTenant, userId, taskId: "cr083-malformed" },
  ] });
}, 120_000);
afterAll(async () => { if (fixture) await fixture.close(); });

describe("CR083 disposable migrated database", () => {
  it("revalidates 1→3 assignments, excludes completed/foreign/malformed tasks and detects unassignment", async () => {
    expect(fixture.applied).toBeGreaterThan(300);
    const initial = await loadLivePersonalTaskSnapshot(input);
    expect(initial.count).toBe(1);
    expect(initial.urgency).toEqual({ overdueCount: 1, dueTodayCount: 0 });
    expect(initial.preview[0]).toMatchObject({ title: "Overdue", workflowStatus: "IN_PROGRESS", deadline: { kind: "OVERDUE" } });
    await fixture.db.taskAssignee.createMany({ data: [
      { tenantId, userId, taskId: "cr083-new" },
      { tenantId, userId, taskId: "cr083-today" },
    ] });
    const updated = await loadLivePersonalTaskSnapshot(input);
    expect(updated.count).toBe(3);
    expect(updated.urgency).toEqual({ overdueCount: 1, dueTodayCount: 1 });
    expect(updated.preview.map(row => row.title)).toEqual(["Overdue", "Today", "New without deadline"]);
    expect(updated.count).toBe(await countMyOpenTasks({ tenantId, userId, permissionKeys: [PERMISSIONS.TASKS_VIEW] }));
    await fixture.db.taskAssignee.deleteMany({ where: { tenantId, userId, taskId: "cr083-urgent" } });
    expect(await loadLivePersonalTaskSnapshot(input)).toMatchObject({ count: 2, urgency: { overdueCount: 0, dueTodayCount: 1 } });
  });

  it("counts more than the candidate cap without fetching all rows", async () => {
    const data = Array.from({ length: 251 }, (_, n) => ({
      id: "cr083-cap-"+n, tenantId, title: "Synthetic "+n,
      dueAt: n < 31 ? new Date("2026-12-28T22:59:59.999Z") :
        n < 48 ? new Date("2026-12-28T23:00:00.000Z") :
        n < 65 ? new Date("2026-12-29T23:00:00.000Z") : null,
    }));
    await fixture.db.task.createMany({ data });
    await fixture.db.taskAssignee.createMany({ data: data.map(task => ({ tenantId, userId, taskId: task.id })) });
    const result = await loadLivePersonalTaskSnapshot(input);
    expect(result.count).toBe(253);
    expect(result.preview).toHaveLength(5);
    expect(result.urgency).toEqual({ overdueCount: 31, dueTodayCount: 18 });
    expect(result.preview.every(row => row.deadline?.kind === "OVERDUE")).toBe(true);
  });

  it("native completion immediately changes the same live web task count on the fully migrated schema", async () => {
    const db = fixture.db;
    const scope = { tenantId, userId, membershipId: memberId };
    const before = await loadLivePersonalTaskSnapshot(input);
    const id = "cr083-native-shared";
    await db.task.create({ data: { id, tenantId, title: "Native and web shared", visibilityScope: "ASSIGNEES_ONLY", dueAt: new Date("2026-12-01") } });
    await db.taskAssignee.create({ data: { tenantId, userId, taskId: id } });
    expect((await loadLivePersonalTaskSnapshot(input)).count).toBe(before.count! + 1);
    const card = (await readNativeAssignedTasks(scope)).find(row => row.id === "task:" + id);
    expect(card?.actions).toEqual(["DONE"]);
    await completeConfirmedAssignedTask(scope, id, card!.version);
    const after = await loadLivePersonalTaskSnapshot(input);
    expect(after.count).toBe(before.count);
    expect(after.urgency).toEqual(before.urgency);
    expect((await readNativeAssignedTasks(scope)).some(row => row.id === "task:" + id)).toBe(false);
    expect(await db.auditLog.count({ where: { tenantId, entityId: id, action: "TASK_COMPLETED" } })).toBe(1);
    expect(invalidation).toHaveBeenCalledWith({ tenantId, userId });
  });

  it("does not show data after removal of current permissions or membership", async () => {
    await fixture.db.userRole.deleteMany({ where: { userId, tenantId } });
    expect((await loadLivePersonalTaskSnapshot(input)).authorized).toBe(false);
    await fixture.db.tenantMembership.update({ where: { id: memberId }, data: { isActive: false } });
    expect(await loadLivePersonalTaskSnapshot(input)).toEqual({ authorized: false, count: null, preview: [], urgency: null });
  });
});
