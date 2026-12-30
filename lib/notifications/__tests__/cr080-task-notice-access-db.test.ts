import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() {
  if (!holder.db) throw new Error("Disposable database not ready");
  return holder.db;
} }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ resolveLiveTenantActor: vi.fn(async () => null) }));
import { setNotificationTaskFollowing } from "../task-notice-follow";
import { getNotificationHeaderSummary, listNotificationsForUser, markNotificationRead, markAllNotificationsRead, setNotificationSnooze } from "../read-service";
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId = "scope-alpha", foreignTenant = "scope-beta", userId = "scope-reader", otherUser = "scope-other";
const view = (filter: Parameters<typeof listNotificationsForUser>[0]["filter"] = "ALL") => listNotificationsForUser({ tenantId, userId, filter, page: 1 });
beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  const db = fixture.db;
  holder.db = db;
  await db.tenant.createMany({ data: [tenantId, foreignTenant].map(id => ({ id, key: id, name: "Synthetic" })) });
  await db.user.createMany({ data: [userId, otherUser].map(id => ({ id, email: id+"@fixture.invalid", firstName: "Synthetic", lastName: "User", passwordHash: "not-a-login" })) });
  await db.tenantMembership.create({ data: { tenantId, userId } });
  const permission = await db.permission.upsert({ where: { key: PERMISSIONS.TASKS_VIEW }, update: {}, create: { key: PERMISSIONS.TASKS_VIEW, name: "Task view", module: "TASKS", scope: "TENANT" } });
  const role = await db.role.create({ data: { key: "scope-role", name: "Task reader", scope: "TENANT", tenantId } });
  await db.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
  await db.userRole.create({ data: { userId, tenantId, roleId: role.id } });
  await db.task.createMany({ data: [
    { id: "scope-assigned", tenantId }, { id: "scope-private", tenantId }, { id: "scope-deleted", tenantId }, { id: "scope-foreign", tenantId: foreignTenant },
  ].map(task => ({ ...task, title: task.id, visibilityScope: "ASSIGNEES_ONLY" as const })) });
  await db.taskAssignee.createMany({ data: [
    { taskId: "scope-assigned", tenantId, userId }, { taskId: "scope-private", tenantId, userId: otherUser },
    { taskId: "scope-deleted", tenantId, userId }, { taskId: "scope-foreign", tenantId: foreignTenant, userId },
  ] });
  const rows = [
    { id: "visible", entityId: "scope-assigned", taskNoticeTaskId: "scope-assigned" },
    { id: "private", entityId: "scope-private", taskNoticeTaskId: "scope-private" },
    { id: "mismatched", entityId: "scope-private", taskNoticeTaskId: "scope-assigned" },
    { id: "foreign", entityId: "scope-foreign", taskNoticeTaskId: "scope-foreign" },
    { id: "deleted", entityId: "scope-deleted", taskNoticeTaskId: "scope-deleted" },
    { id: "legacy", entityId: "scope-assigned", taskNoticeTaskId: null },
  ];
  for (const row of rows) {
    await db.notification.create({ data: { ...row, tenantId, recipientUserId: userId, type: "TASK_MENTION", category: "TASK", entityType: "TASK", title: row.id, body: "Synthetic", href: "/dashboard", deduplicationKey: row.id } });
    await db.notificationDelivery.create({ data: { tenantId, notificationId: row.id, channel: "IN_APP", status: "SENT" } });
  }
  await db.notification.create({ data: { id: "unrelated", tenantId, recipientUserId: userId, type: "TEAM_ANNOUNCEMENT_PUBLISHED", category: "COMMUNICATION", title: "Synthetic unrelated notice", body: "Synthetic", href: "/dashboard", deduplicationKey: "unrelated" } });
  await db.notificationDelivery.create({ data: { tenantId, notificationId: "unrelated", channel: "IN_APP", status: "SENT" } });
  await db.task.delete({ where: { id: "scope-deleted" } });
}, 120_000);
afterAll(async () => { if (fixture) await fixture.close(); });
it("applies live task visibility before inbox pagination, counts and mutations", async () => {
  expect((await view()).items.map(n => n.id).sort()).toEqual(["unrelated", "visible"]);
  expect((await getNotificationHeaderSummary(tenantId, userId)).unreadCount).toBe(2);
  expect((await view()).items.find(row => row.id === "visible")?.taskFollowing).toBe(false);
  expect((await view()).items.find(row => row.id === "unrelated")?.taskFollowing).toBeUndefined();
  expect(await setNotificationTaskFollowing(tenantId, userId, "visible", true)).toEqual({taskId:"scope-assigned",isFollowing:true});
  expect((await view()).items.find(row => row.id === "visible")?.taskFollowing).toBe(true);
  expect((await fixture.db.notification.findUniqueOrThrow({where:{id:"visible"}})).readAt).toBeNull();
  expect(await setNotificationTaskFollowing(tenantId,userId,"visible",false)).toEqual({taskId:"scope-assigned",isFollowing:false});
  for (const id of ["private", "mismatched", "foreign", "deleted", "legacy"]) {
    await expect(setNotificationTaskFollowing(tenantId,userId,id,true)).rejects.toThrow();
    await expect(markNotificationRead(tenantId, userId, id, true)).rejects.toThrow("Notification not found");
    await expect(setNotificationSnooze(tenantId, userId, id, "hour")).rejects.toThrow("Notification not found");
  }
  await setNotificationSnooze(tenantId, userId, "visible", "hour");
  expect((await view("LATER")).items.map(n => n.id)).toEqual(["visible"]);
  await fixture.db.taskAssignee.deleteMany({ where: { taskId: "scope-assigned", tenantId, userId } });
  expect((await view("LATER")).totalCount).toBe(0);
  await expect(setNotificationTaskFollowing(tenantId,userId,"visible",true)).rejects.toThrow();
  expect(await markAllNotificationsRead(tenantId, userId)).toBe(1);
  expect((await fixture.db.notification.findUniqueOrThrow({ where: { id: "visible" } })).readAt).toBeNull();
  await expect(setNotificationSnooze(tenantId, userId, "visible", "clear")).rejects.toThrow("Notification not found");
  await fixture.db.taskAccessGrant.create({ data: { tenantId, taskId: "scope-assigned", userId, subjectType: "USER" } });
  expect((await view("LATER")).items.map(n => n.id)).toEqual(["visible"]);
  await fixture.db.userRole.deleteMany({ where: { tenantId, userId } });
  expect((await view("LATER")).totalCount).toBe(0);
  await expect(markNotificationRead(tenantId, userId, "visible", true)).rejects.toThrow("Notification not found");
}, 30_000);
