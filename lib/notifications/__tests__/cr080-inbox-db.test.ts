import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() {
  if (!holder.db) throw new Error("Disposable DB not ready");
  return holder.db;
} }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ resolveLiveTenantActor: vi.fn(async () => null) }));

import { getNotificationHeaderSummary, listNotificationsForUser, setNotificationSnooze, markNotificationRead } from "../read-service";

let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId = "cr080-inbox-alpha", userId = "cr080-inbox-user";
const otherTenant = "cr080-inbox-beta", otherUser = "cr080-inbox-other";
const view = (filter: Parameters<typeof listNotificationsForUser>[0]["filter"], page = 1) =>
  listNotificationsForUser({ tenantId, userId, filter, page });

beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  holder.db = fixture.db;
  const db = fixture.db;
  await db.tenant.createMany({ data: [tenantId, otherTenant].map(id => ({ id, key: id, name: "Synthetic" })) });
  await db.user.createMany({ data: [userId, otherUser].map(id => ({ id, email: id+"@fixture.invalid", firstName: "Synthetic", lastName: "User", passwordHash: "not-a-login" })) });
  await db.tenantMembership.create({ data: { tenantId, userId } });
  const permission = await db.permission.upsert({ where: { key: PERMISSIONS.TASKS_VIEW }, update: {}, create: { key: PERMISSIONS.TASKS_VIEW, name: "Task view", module: "TASKS", scope: "TENANT" } });
  const role = await db.role.create({ data: { key: "cr080-inbox-role", name: "Task reader", scope: "TENANT", tenantId } });
  await db.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
  await db.userRole.create({ data: { userId, tenantId, roleId: role.id } });
  await db.task.create({ data: { id: "cr080-inbox-task", tenantId, title: "Synthetic task", visibilityScope: "ASSIGNEES_ONLY" } });
  await db.taskAssignee.create({ data: { tenantId, userId, taskId: "cr080-inbox-task" } });
  const rows = [
    { id: "assigned", type: "TASK_ASSIGNED", tenantId, recipientUserId: userId },
    { id: "mention", type: "TASK_MENTION", tenantId, recipientUserId: userId },
    { id: "due", type: "TASK_DUE_SOON", tenantId, recipientUserId: userId },
    { id: "other-user", type: "TASK_ASSIGNED", tenantId, recipientUserId: otherUser },
    { id: "other-club", type: "TASK_MENTION", tenantId: otherTenant, recipientUserId: userId },
    { id: "hidden", type: "TARGET_ASSIGNED", tenantId, recipientUserId: userId },
    { id: "not-delivered", type: "TASK_MENTION", tenantId, recipientUserId: userId },
  ] as const;
  for (const row of rows) {
    await db.notification.create({ data: { ...row, ...(row.type.startsWith("TASK_") ? { entityType: "TASK", entityId: "cr080-inbox-task", taskNoticeTaskId: "cr080-inbox-task" } : {}), category: "TASK", title: row.id, body: "Synthetic", href: "/dashboard", deduplicationKey: row.id } });
    await db.notificationDelivery.create({ data: { tenantId: row.tenantId, notificationId: row.id, channel: "IN_APP", status: row.id === "not-delivered" ? "SKIPPED" : "SENT" } });
  }
}, 120_000);

afterAll(async () => { if (fixture) await fixture.close(); });

it("replays migrations and checks filtered counts, snooze, expiry, restoration and read state under actual database constraints", async () => {
  expect(fixture.applied).toBeGreaterThan(300);
  expect(await view("ALL")).toMatchObject({ totalCount: 3, unreadCount: 3 });
  expect((await view("ASSIGNED")).items.map(row => row.id)).toEqual(["assigned"]);
  expect((await view("MENTIONS")).items.map(row => row.id)).toEqual(["mention"]);
  expect((await getNotificationHeaderSummary(tenantId, userId, "badge")).unreadCount).toBe(3);
  for (const id of ["other-user", "other-club", "hidden", "not-delivered"]) {
    await expect(setNotificationSnooze(tenantId, userId, id, "hour")).rejects.toThrow("Notification not found");
  }
  await setNotificationSnooze(tenantId, userId, "assigned", "hour");
  expect((await getNotificationHeaderSummary(tenantId, userId, "badge")).unreadCount).toBe(2);
  expect((await view("ASSIGNED")).totalCount).toBe(0);
  expect((await view("LATER")).items.map(row => row.id)).toEqual(["assigned"]);
  expect((await fixture.db.notification.findUniqueOrThrow({ where: { id: "assigned" } })).readAt).toBeNull();
  await setNotificationSnooze(tenantId, userId, "assigned", "clear");
  expect((await getNotificationHeaderSummary(tenantId, userId, "badge")).unreadCount).toBe(3);
  await setNotificationSnooze(tenantId, userId, "mention", "day");
  await markNotificationRead(tenantId, userId, "mention", true);
  await fixture.db.notification.update({ where: { id: "mention" }, data: { snoozedUntil: new Date(Date.now()-1000) } });
  expect((await view("LATER")).totalCount).toBe(0);
  expect(await view("MENTIONS")).toMatchObject({ totalCount: 1, unreadCount: 0, items: [{ id: "mention", unread: false }] });
  expect((await getNotificationHeaderSummary(tenantId, userId, "badge")).unreadCount).toBe(2);
}, 30_000);
