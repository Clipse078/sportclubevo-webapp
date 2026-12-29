import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "../route";

const db = vi.hoisted(() => ({ count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() }));
const context = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { notification: db } }));
vi.mock("@/lib/notifications/server-context", () => ({ getNotificationRecipientContext: context }));

beforeEach(() => {
  vi.clearAllMocks();
  context.mockResolvedValue({ tenantId: "club-a", userId: "person-a" });
  db.findFirst.mockResolvedValue(null);
  db.count.mockResolvedValue(17);
  db.findMany.mockResolvedValue([]);
});

it("limits initial badge to one scoped existence probe, one authorised unread count and no message rows", async () => {
  const result = await GET(new Request("http://localhost/api/notifications/summary?view=badge&tenantId=other"));
  expect(result.headers.get("cache-control")).toContain("no-store");
  expect(await result.json()).toEqual({ unreadCount: 17, latest: [] });
  expect(db.count).toHaveBeenCalledExactlyOnceWith({ where: {
    tenantId: "club-a", recipientUserId: "person-a", readAt: null,
    deliveries: { some: { channel: "IN_APP", status: "SENT" } },
    AND: [{ type: { notIn: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } }],
  } });
  expect(db.findFirst).toHaveBeenCalledExactlyOnceWith({where:{AND:[{tenantId:"club-a",recipientUserId:"person-a",readAt:null,deliveries:{some:{channel:"IN_APP",status:"SENT"}}},{tenantId:"club-a",recipientUserId:"person-a",type:{in:["TARGET_ASSIGNED","STRATEGY_ASSIGNED"]}}]},select:{id:true}});
  expect(db.findMany).not.toHaveBeenCalled();
});

it("retains the latest messages on normal open", async () => {
  await GET(new Request("http://localhost/api/notifications/summary"));
  expect(db.findMany).toHaveBeenCalledExactlyOnceWith({
    where: { tenantId: "club-a", recipientUserId: "person-a",
      deliveries: { some: { channel: "IN_APP", status: "SENT" } },
      AND: [{ type: { notIn: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } }] },
    take: 10, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
});

it("rejects unauthenticated badge requests before any inbox read", async () => {
  context.mockResolvedValue(null);
  expect((await GET(new Request("http://localhost/api/notifications/summary?view=badge"))).status).toBe(401);
  expect(db.findFirst).not.toHaveBeenCalled();
  expect(db.count).not.toHaveBeenCalled();
  expect(db.findMany).not.toHaveBeenCalled();
});
