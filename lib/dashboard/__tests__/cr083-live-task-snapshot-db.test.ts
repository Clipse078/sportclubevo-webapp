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

import { resolveLiveTaskDeadlineWindow } from "@/lib/tasks/live-task-deadline-window";
import { loadMyOpenTaskSnapshot } from "@/lib/tasks/my-open-tasks-personal-actions";
import { liveTaskRevision, loadLivePersonalTaskSnapshot } from "../live-personal-task-snapshot";
import { countMyOpenTasks } from "@/lib/tasks/task-service";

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
    { id: "cr083-new", tenantId, title: "New without deadline", createdAt: new Date("2026-01-01") },
    { id: "cr083-today", tenantId, title: "Today", dueAt: new Date("2026-12-29") },
    { id: "cr083-done", tenantId, title: "Completed", status: "DONE", dueAt: new Date("2026-12-01") },
    { id: "cr083-other-task", tenantId, title: "Another account", dueAt: new Date("2026-12-01") },
    { id: "cr083-foreign-task", tenantId: foreignTenant, title: "Foreign tenant", dueAt: new Date("2026-12-01") },
    { id: "cr083-malformed", tenantId, title: "Malformed assignment", dueAt: new Date("2026-12-01") },
  ] });
  await db.taskAssignee.createMany({ data: [
    { tenantId, userId, taskId: "cr083-urgent", assignedAt: new Date("2026-12-01") },
    { tenantId, userId, taskId: "cr083-done" },
    { tenantId, userId: otherUser, taskId: "cr083-other-task" },
    { tenantId: foreignTenant, userId, taskId: "cr083-foreign-task" },
    { tenantId: foreignTenant, userId, taskId: "cr083-malformed" },
  ] });
}, 120_000);
afterAll(async () => { if (fixture) await fixture.close(); });

describe("CR083 disposable migrated database", () => {
  it("keeps the compact signal aligned with authorised preview, assignment scope and tenant midnight", async () => {
    const db = fixture.db;
    const initial = await loadLivePersonalTaskSnapshot(input);
    expect(initial.authorized).toBe(true);
    expect(await liveTaskRevision(input)).toBe(initial.revision);
    await db.task.update({where:{id:"cr083-other-task"},data:{title:"Other user changed"}});
    await db.task.update({where:{id:"cr083-foreign-task"},data:{title:"Other tenant changed"}});
    expect(await liveTaskRevision(input)).toBe(initial.revision);
    const nextDay = { ...input, now: new Date("2026-12-29T23:00:00Z") };
    expect(await liveTaskRevision(nextDay)).not.toBe(initial.revision);
    expect(await liveTaskRevision(nextDay)).toBe((await loadLivePersonalTaskSnapshot(nextDay)).revision);
    try {
      for (const data of [{title:"Changed"}, {priority:"HIGH" as const}, {dueAt:new Date("2026-12-31")}, {status:"DONE" as const}]) {
        const before = await liveTaskRevision(input);
        await db.task.update({where:{id:"cr083-urgent"},data});
        const after = await liveTaskRevision(input);
        expect(after).not.toBe(before);
        expect(after).toBe((await loadLivePersonalTaskSnapshot(input)).revision);
      }
    } finally {
      await db.task.update({where:{id:"cr083-urgent"},data:{
        title:"Overdue",priority:"NORMAL",status:"IN_PROGRESS",dueAt:new Date("2026-12-01"),
      }});
    }
  }, 30_000);

  it("revalidates 1→3 assignments, excludes completed/foreign/malformed tasks and detects unassignment", async () => {
    expect(fixture.applied).toBeGreaterThan(300);
    const initial = await loadLivePersonalTaskSnapshot(input);
    expect(initial.count).toBe(1);
    expect(initial.urgency).toEqual({ overdueCount: 1, dueTodayCount: 0, assignedTodayCount: 0 });
    expect(initial.preview[0]).toMatchObject({ title: "Overdue", workflowStatus: "IN_PROGRESS", deadline: { kind: "OVERDUE" } });
    await fixture.db.taskAssignee.createMany({ data: [
      { tenantId, userId, taskId: "cr083-new", assignedAt: new Date("2026-12-29T08:00:00Z") },
      { tenantId, userId, taskId: "cr083-today", assignedAt: new Date("2026-12-28T08:00:00Z") },
    ] });
    const updated = await loadLivePersonalTaskSnapshot(input);
    expect(updated.count).toBe(3);
    expect(await liveTaskRevision(input)).toBe(updated.revision);
    expect(updated.revision).not.toBe(initial.revision);
    expect(updated.urgency).toEqual({ overdueCount: 1, dueTodayCount: 1, assignedTodayCount: 1 });
    expect(updated.preview.map(row => row.title)).toEqual(["Overdue", "Today", "New without deadline"]);
    expect(updated.preview.find(row => row.title === "New without deadline")?.assignedToday).toBe(true);
    expect(updated.count).toBe(await countMyOpenTasks({ tenantId, userId, permissionKeys: [PERMISSIONS.TASKS_VIEW] }));
    await fixture.db.taskAssignee.deleteMany({ where: { tenantId, userId, taskId: "cr083-urgent" } });
    expect(await loadLivePersonalTaskSnapshot(input)).toMatchObject({ count: 2, urgency: { overdueCount: 0, dueTodayCount: 1, assignedTodayCount: 1 } });
  });

  it("prioritizes a newly assigned older undated task over distant deadlines", async () => {
    const db = fixture.db;
    const rows = Array.from({ length: 8 }, (_, n) => ({ id: "cr083-distant-"+n, tenantId, title: "Distant "+n, dueAt: new Date("2027-04-01"), createdAt: new Date("2026-01-01") }));
    await db.task.createMany({ data: rows });
    await db.taskAssignee.createMany({ data: rows.map(row => ({ tenantId, userId, taskId: row.id, assignedAt: new Date("2026-12-01") })) });
    const result = await loadLivePersonalTaskSnapshot(input);
    expect(result.preview[0].title).toBe("Today");
    expect(result.preview[1]).toMatchObject({ title: "New without deadline", assignedToday: true });
    expect(result.preview.slice(2).every(row => row.assignedToday === false)).toBe(true);
    await db.task.deleteMany({ where: { tenantId, id: { in: rows.map(row => row.id) } } });
  });

  it("preserves deadline buckets, sorts by explicit priority before cap and omits non-elevated priority", async () => {
    const db=fixture.db;
    const seeds=Array.from({length:8},(_,n)=>({id:"cr083-priority-"+n,tenantId,title:"Priority "+n,dueAt:new Date("2027-04-01"),priority:n===7?"URGENT" as const:n===6?"HIGH" as const:"NORMAL" as const}));
    await db.task.createMany({data:seeds});
    await db.taskAssignee.createMany({data:seeds.map(row=>({tenantId,userId,taskId:row.id,assignedAt:new Date("2026-12-01")}))});
    const result=await loadLivePersonalTaskSnapshot(input);
    expect(result.preview.map(row=>row.title).slice(0,4)).toEqual(["Today","New without deadline","Priority 7","Priority 6"]);
    expect(result.preview[2].priority).toBe("URGENT");
    expect(result.preview[3].priority).toBe("HIGH");
    expect(result.preview[4]).not.toHaveProperty("priority");
    await db.task.update({where:{id:"cr083-priority-7"},data:{priority:"LOW"}});
    expect((await loadLivePersonalTaskSnapshot(input)).preview[2]).toMatchObject({title:"Priority 6",priority:"HIGH"});
    await db.task.deleteMany({where:{tenantId,id:{in:seeds.map(row=>row.id)}}});
  });

  it("counts more than the candidate cap without fetching all rows", async () => {
    const data = Array.from({ length: 251 }, (_, n) => ({
      id: "cr083-cap-"+n, tenantId, title: "Synthetic "+n,
      dueAt: n < 31 ? new Date("2026-12-28T22:59:59.999Z") :
        n < 48 ? new Date("2026-12-28T23:00:00.000Z") :
        n < 65 ? new Date("2026-12-29T23:00:00.000Z") : null,
    }));
    await fixture.db.task.createMany({ data });
    await fixture.db.taskAssignee.createMany({ data: data.map((task,n) => ({ tenantId, userId, taskId: task.id, assignedAt: n<100?new Date("2026-12-29T08:00:00Z"):new Date("2026-12-01") })) });
    const result = await loadLivePersonalTaskSnapshot(input);
    expect(result.count).toBe(253);
    expect(result.preview).toHaveLength(5);
    expect(result.urgency).toEqual({ overdueCount: 31, dueTodayCount: 18, assignedTodayCount: 101 });
    expect(result.preview.every(row => row.deadline?.kind === "OVERDUE")).toBe(true);
  });

  it("measures 100 alternating unchanged reads without returning task details to the poller", async () => {
    const db = fixture.db;
    const ctx = { tenantId, userId, permissionKeys:[PERMISSIONS.TASKS_VIEW] };
    const bounds = resolveLiveTaskDeadlineWindow(input.now, input.fmtCfg.timezone);
    const full = { ms: [] as number[], bytes: 0, calls: 0 };
    const compact = { ms: [] as number[], bytes: 0, calls: 0 };
    let target = full;
    const sample = await loadLivePersonalTaskSnapshot(input);
    expect(await liveTaskRevision(input)).toBe(sample.revision);
    const expected = (await loadMyOpenTaskSnapshot(ctx,5,bounds)).revisionKeys;
    expect(expected).toHaveLength(5);
    // Count raw task statements and serialized result bytes. Exclude auth, transport and unrelated work.
    holder.db = new Proxy(db, {
      get(client, key) {
        if (key !== "$queryRaw") return Reflect.get(client,key,client);
        return async (...args: Parameters<PrismaClient["$queryRaw"]>) => {
          const rows = await client.$queryRaw(...args);
          target.calls++;
          target.bytes += Buffer.byteLength(JSON.stringify(rows));
          if (target === compact && Array.isArray(rows) && rows.some(row => "title" in row || "id" in row)) {
            throw new Error("Compact read disclosed task columns");
          }
          return rows;
        };
      },
    });
    try {
      for (let i=0; i<100; i++) {
        for (const mode of i%2 ? [compact,full] : [full,compact]) {
          target = mode;
          const start = performance.now();
          // Offset zero selects the pre-change full task columns, without a dashboard stamp.
          const result = mode === full ? await loadMyOpenTaskSnapshot(ctx,5,bounds,0)
            : await loadMyOpenTaskSnapshot(ctx,5,bounds,undefined,true);
          target.ms.push(performance.now()-start);
          expect(result.count).toBe(sample.count);
          if (mode === compact) {
            expect(result.tasks).toHaveLength(0);
            expect(result.revisionKeys).toEqual(expected);
          } else expect(result.tasks).toHaveLength(5);
        }
      }
    } finally { holder.db = db; }
    expect(full.calls).toBe(100);
    expect(compact.calls).toBe(100);
    expect(compact.bytes).toBeLessThan(full.bytes);
    for (const mode of [full,compact]) {
      const sorted = [...mode.ms].sort((a,b)=>a-b);
      console.log("SCE_TASK_WINDOW",JSON.stringify({
        mode:mode===full?"full":"compact", count:sample.count, samples:sorted.length,
        rawCalls:mode.calls, serializedBytes:mode.bytes, p50:sorted[49], p75:sorted[74], p95:sorted[94], worst:sorted[99],
      }));
    }
  }, 60_000);

  it("does not show data after removal of current permissions or membership", async () => {
    await fixture.db.userRole.deleteMany({ where: { userId, tenantId } });
    expect(await liveTaskRevision(input)).toBeNull();
    expect((await loadLivePersonalTaskSnapshot(input)).authorized).toBe(false);
    await fixture.db.tenantMembership.update({ where: { id: memberId }, data: { isActive: false } });
    expect(await loadLivePersonalTaskSnapshot(input)).toEqual({ authorized: false, count: null, preview: [], urgency: null });
  });
});
