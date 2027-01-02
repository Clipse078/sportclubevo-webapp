import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  membership: vi.fn(), renderMembership: vi.fn(), capacity: vi.fn(), permissions: vi.fn(), snapshot: vi.fn(), session: vi.fn(), active: vi.fn(), tenant:vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {tenant:{findFirst:mocks.tenant}} }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: mocks.session }));
vi.mock("@/lib/auth/active-tenant-membership", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/active-tenant-membership")>()),
  isOwnAccountMembershipActive: mocks.active,
}));
vi.mock("@/lib/db/preview-capacity", () => ({ capacityPreview: mocks.capacity }));
vi.mock("@/lib/permissions/services/render-permission-snapshot", () => ({ getRenderPermissionSnapshot: mocks.renderMembership }));
vi.mock("@/lib/permissions/active-render-membership", () => ({ getActiveRenderMembership: mocks.membership }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({ getRequestEffectivePermissions: mocks.permissions }));
vi.mock("@/lib/tasks/task-service", () => ({ getMyOpenTaskSnapshot: mocks.snapshot }));

import { liveTaskRevision, loadLivePersonalTaskSnapshot } from "../live-personal-task-snapshot";
import { personalTaskRevision } from "../personal-task-revision";
import { readPersonalTaskRevision } from "../read-personal-task-revision";

const input = { tenantId: "tenant-a", userId: "user-a", now: new Date("2026-12-29T12:00:00Z"), fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" } };
const window = { todayStart: new Date("2026-12-28T23:00:00Z"), tomorrowStart: new Date("2026-12-29T23:00:00Z") };
const task = (id: string, dueAt: string | null, status = "OPEN") => ({ id, title: id, dueAt, status, parentTask: null });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.membership.mockResolvedValue({ id: "membership" });
  mocks.renderMembership.mockResolvedValue({ membershipId: "membership" });
  mocks.capacity.mockReturnValue(false);
  mocks.session.mockResolvedValue({ user: { id: "user-a", activeTenantId: "tenant-a", activeMembershipId: "membership" } });
  mocks.active.mockResolvedValue(true);
  mocks.tenant.mockResolvedValue({locale:"de-CH",timezone:"Europe/Zurich"});
  mocks.permissions.mockResolvedValue({ tenant: [PERMISSIONS.TASKS_VIEW], platform: [] });
});

describe("CR083 live task snapshot", () => {
  it("shares the exact live render membership but independently rechecks it before disclosure", async () => {
    mocks.snapshot.mockResolvedValue({ count: 1, overdueCount: 0, dueTodayCount: 0, assignedTodayCount: 0, tasks: [task("private", null)] });
    expect((await loadLivePersonalTaskSnapshot(input)).authorized).toBe(true);
    expect(mocks.renderMembership).toHaveBeenCalledExactlyOnceWith(expect.anything(), "user-a", "tenant-a");
    expect(mocks.membership).not.toHaveBeenCalled();
    expect(mocks.active).toHaveBeenCalledExactlyOnceWith(expect.anything(), { userId: "user-a", tenantId: "tenant-a", membershipId: "membership" });
    expect(mocks.active.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.snapshot.mock.invocationCallOrder[0]);
  });

  it("keeps the exact initial membership query for capacity preview and compact revision polling", async () => {
    mocks.snapshot.mockResolvedValue({ count: 0, overdueCount: 0, dueTodayCount: 0, assignedTodayCount: 0, tasks: [] });
    mocks.capacity.mockReturnValue(true);
    expect((await loadLivePersonalTaskSnapshot(input)).authorized).toBe(true);
    mocks.capacity.mockReturnValue(false);
    expect(await liveTaskRevision(input)).toMatch(/^[0-9a-f]{64}$/);
    expect(mocks.renderMembership).not.toHaveBeenCalled();
    expect(mocks.membership).toHaveBeenCalledTimes(2);
    expect(mocks.active).toHaveBeenCalledTimes(2);
    expect(mocks.snapshot.mock.calls[1]).toEqual([expect.objectContaining({ tenantId: "tenant-a", userId: "user-a" }), 5, expect.objectContaining(window), true]);
    mocks.membership.mockResolvedValue({ id: "replacement" });
    expect(await liveTaskRevision(input)).toBeNull();
    expect(mocks.snapshot).toHaveBeenCalledTimes(2);
  });

  it("shows overdue, today and undated tasks with canonical IDs and status", async () => {
    mocks.snapshot.mockResolvedValue({ count: 3, overdueCount: 1, dueTodayCount: 1, assignedTodayCount: 0, tasks: [
      { ...task("overdue", "2026-12-20T00:00:00Z", "IN_PROGRESS"), priority:"URGENT" },
      task("today", "2026-12-29T00:00:00Z"),
      { ...task("undated", null), priority:"NORMAL" },
    ] });
    const result = await loadLivePersonalTaskSnapshot(input);
    expect(result.count).toBe(3);
    expect(result.urgency).toEqual({ overdueCount: 1, dueTodayCount: 1, assignedTodayCount: 0 });
    expect(result.preview.map((t) => t.deadline?.kind)).toEqual(["OVERDUE", "TODAY", "NONE"]);
    expect(result.preview[0]).toMatchObject({ href: "/dashboard/aufgaben/overdue", workflowStatus: "IN_PROGRESS", priority:"URGENT" });
    expect(result.preview[2]).not.toHaveProperty("priority");
    expect(mocks.snapshot).toHaveBeenCalledWith({
      tenantId: "tenant-a", userId: "user-a", permissionKeys: [PERMISSIONS.TASKS_VIEW],
    }, 5, expect.objectContaining(window));
  });

  it("re-reads current assignments on each request rather than serving a stored snapshot", async () => {
    mocks.snapshot.mockResolvedValueOnce({ count: 1, overdueCount: 0, dueTodayCount: 0, assignedTodayCount: 0, tasks: [task("one", null)] })
      .mockResolvedValueOnce({ count: 3, overdueCount: 0, dueTodayCount: 0, assignedTodayCount: 0, tasks: [task("one", null), task("two", null), task("three", null)] });
    expect((await loadLivePersonalTaskSnapshot(input)).count).toBe(1);
    expect((await loadLivePersonalTaskSnapshot(input)).count).toBe(3);
    expect(mocks.snapshot).toHaveBeenCalledTimes(2);
  });

  it("does not read task rows for a revoked or inactive account", async () => {
    mocks.renderMembership.mockResolvedValue({ membershipId: null });
    expect(await loadLivePersonalTaskSnapshot(input)).toEqual({ authorized: false, count: null, preview: [], urgency: null });
    expect(mocks.permissions).not.toHaveBeenCalled();
    expect(mocks.snapshot).not.toHaveBeenCalled();
  });

  it("does not infer task access from unrelated module permissions", async () => {
    mocks.permissions.mockResolvedValue({ tenant: [PERMISSIONS.EVENTS_VIEW], platform: [] });
    expect((await loadLivePersonalTaskSnapshot(input)).authorized).toBe(false);
    expect(mocks.snapshot).not.toHaveBeenCalled();
  });

  it("rechecks the exact receiving tenant and account on a switch", async () => {
    mocks.snapshot.mockResolvedValue({ count: 0, overdueCount: 0, dueTodayCount: 0, assignedTodayCount: 0, tasks: [] });
    mocks.session.mockResolvedValue({ user: { id: "user-b", activeTenantId: "tenant-b", activeMembershipId: "membership" } });
    await loadLivePersonalTaskSnapshot({ ...input, tenantId: "tenant-b", userId: "user-b" });
    expect(mocks.renderMembership).toHaveBeenCalledWith(expect.anything(), "user-b", "tenant-b");
    expect(mocks.membership).not.toHaveBeenCalled();
    expect(mocks.permissions).toHaveBeenCalledWith("user-b", "tenant-b");
    expect(mocks.snapshot).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "tenant-b", userId: "user-b" }), 5, expect.objectContaining(window));
  });
  it("rejects impersonated, mismatched and replaced session membership before reading tasks", async () => {
    for (const user of [
      { id: "user-a", activeTenantId: "tenant-a", activeMembershipId: "membership", isImpersonating: true },
      { id: "user-a", activeTenantId: "tenant-b", activeMembershipId: "membership" },
      { id: "user-a", activeTenantId: "tenant-a", activeMembershipId: "old-membership" },
    ]) {
      mocks.session.mockResolvedValue({ user });
      expect((await loadLivePersonalTaskSnapshot(input)).authorized).toBe(false);
    }
    expect(mocks.snapshot).not.toHaveBeenCalled();
  });

  it("does not disclose a snapshot if the receiving membership is revoked during the read", async () => {
    mocks.snapshot.mockResolvedValue({ count: 1, overdueCount: 1, dueTodayCount: 0, assignedTodayCount: 0, tasks: [task("private", null)] });
    mocks.active.mockResolvedValue(false);
    expect(await loadLivePersonalTaskSnapshot(input)).toEqual({ authorized: false, count: null, preview: [], urgency: null });
  });

});

it("personal revision is stable for identical projection, changes for assignment and title, never exposes content",async()=>{
  mocks.snapshot.mockResolvedValue({count:1,overdueCount:0,dueTodayCount:0,assignedTodayCount:0,tasks:[task("private",null)]});
  const one=await readPersonalTaskRevision();
  const same=await readPersonalTaskRevision();
  expect(one).toEqual(same);
  expect(one).toMatchObject({status:"ok",revision:expect.stringMatching(/^[0-9a-f]{64}$/)});
  expect(JSON.stringify(one)).not.toContain("private");
  mocks.snapshot.mockResolvedValue({count:1,overdueCount:0,dueTodayCount:0,assignedTodayCount:0,tasks:[{...task("private",null),title:"renamed"}]});
  expect(await readPersonalTaskRevision()).not.toEqual(one);
  mocks.snapshot.mockResolvedValue({count:1,overdueCount:0,dueTodayCount:0,assignedTodayCount:0,tasks:[{...task("private",null),priority:"HIGH"}]});
  const priorityChange=await readPersonalTaskRevision();
  expect(priorityChange).not.toEqual(one);
  mocks.snapshot.mockResolvedValue({count:1,overdueCount:0,dueTodayCount:0,assignedTodayCount:1,tasks:[{...task("private",null),priority:"HIGH"}]});
  expect(await readPersonalTaskRevision()).not.toEqual(priorityChange);
  mocks.active.mockResolvedValue(false);
  expect(await readPersonalTaskRevision()).toEqual({status:"unavailable"});
  expect(personalTaskRevision({authorized:false,count:null,preview:[],urgency:null})).toBeNull();
});
it("revision action rejects impersonation and never reads a client-selected account",async()=>{
  mocks.session.mockResolvedValue({user:{id:"user-a",activeTenantId:"tenant-a",activeMembershipId:"membership",isImpersonating:true}});
  expect(await readPersonalTaskRevision()).toEqual({status:"unavailable"});
  expect(mocks.snapshot).not.toHaveBeenCalled();
  expect(mocks.tenant).not.toHaveBeenCalled();
});
