import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "../route";

const db = vi.hoisted(() => ({ count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() }));
const context = vi.hoisted(() => vi.fn());
vi.mock("@/lib/tasks/server-context", () => ({ buildTaskServiceContextForActor: vi.fn() }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ resolveLiveTenantActor: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { notification: db } }));
vi.mock("@/lib/notifications/server-context", () => ({ getNotificationRecipientContext: context }));

beforeEach(() => {
  vi.clearAllMocks();
  context.mockResolvedValue({ tenantId: "club-a", userId: "person-a" });
  db.count.mockResolvedValue(17);
  db.findFirst.mockResolvedValue(null);
  db.findMany.mockResolvedValue([]);
});

it("limits initial badge to one authorised unread count and no message rows", async () => {
  const result = await GET(new Request("http://localhost/api/notifications/summary?view=badge&tenantId=other"));
  expect(result.headers.get("cache-control")).toContain("no-store");
  expect(await result.json()).toEqual({ unreadCount: 17, latest: [] });
  expect(db.count).toHaveBeenCalledExactlyOnceWith({ where: {
    tenantId: "club-a", recipientUserId: "person-a", readAt: null,
    deliveries: { some: { channel: "IN_APP", status: "SENT" } },
    OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: expect.any(Date) } }],
    AND: [{ type: { notIn: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } }, { AND: [{ type: { notIn: ["TASK_ASSIGNED", "SUBTASK_ASSIGNED", "TASK_DUE_SOON", "TASK_OVERDUE", "TASK_DEADLINE_CHANGED", "TASK_REMINDER", "TASK_MENTION", "TASK_COMMENT"] } }, { OR: [{ entityType: null }, { entityType: { not: "TASK" } }] }] }, { AND: [{ type: { notIn: ["REQUIREMENT_ASSIGNED", "REQUIREMENT_REMINDER", "REQUIREMENT_OVERDUE", "REQUIREMENT_CHANGED", "REQUIREMENT_CANCELLED"] } }, { OR: [{ entityType: null }, { entityType: { not: "REQUIREMENT" } }] }] }],
  } });
  expect(db.findMany).not.toHaveBeenCalled();
});

it("retains the latest messages on normal open", async () => {
  await GET(new Request("http://localhost/api/notifications/summary"));
  expect(db.findMany).toHaveBeenCalledExactlyOnceWith({
    where: { tenantId: "club-a", recipientUserId: "person-a",
      deliveries: { some: { channel: "IN_APP", status: "SENT" } },
      OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: expect.any(Date) } }],
      AND: [{ type: { notIn: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } }, { AND: [{ type: { notIn: ["TASK_ASSIGNED", "SUBTASK_ASSIGNED", "TASK_DUE_SOON", "TASK_OVERDUE", "TASK_DEADLINE_CHANGED", "TASK_REMINDER", "TASK_MENTION", "TASK_COMMENT"] } }, { OR: [{ entityType: null }, { entityType: { not: "TASK" } }] }] }, { AND: [{ type: { notIn: ["REQUIREMENT_ASSIGNED", "REQUIREMENT_REMINDER", "REQUIREMENT_OVERDUE", "REQUIREMENT_CHANGED", "REQUIREMENT_CANCELLED"] } }, { OR: [{ entityType: null }, { entityType: { not: "REQUIREMENT" } }] }] }] },
    select: { id: true, type: true, category: true, title: true, body: true, href: true,
      entityType: true, entityId: true, assignmentTargetId: true, assignmentStrategyId: true,
      taskNoticeTaskId: true, readAt: true, snoozedUntil: true, createdAt: true, updatedAt: true,
      requirementNoticeRecipient: { select: { id: true, requirementId: true } } },
    take: 10, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
});

it("rejects unauthenticated badge requests before any inbox read", async () => {
  context.mockResolvedValue(null);
  expect((await GET(new Request("http://localhost/api/notifications/summary?view=badge"))).status).toBe(401);
  expect(db.count).not.toHaveBeenCalled();
  expect(db.findMany).not.toHaveBeenCalled();
});


it("loads authorised bell rows concurrently with the unread count and selects only display fields", async () => {
  let resolveCount!: (count: number) => void;
  db.count.mockReturnValueOnce(new Promise<number>(resolve => { resolveCount = resolve; }));
  const result = GET(new Request("http://localhost/api/notifications/summary"));
  await vi.waitFor(() => expect(db.findMany).toHaveBeenCalledOnce());
  resolveCount(4);
  expect(await (await result).json()).toEqual({ unreadCount: 4, latest: [] });
  const query = db.findMany.mock.calls[0][0];
  expect(query.select).not.toHaveProperty("deduplicationKey");
  expect(query.select).not.toHaveProperty("recipientUserId");
});
