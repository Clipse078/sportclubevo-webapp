import { beforeEach, expect, it, vi } from "vitest";
import { PATCH } from "../route";
import { NotificationAccessError } from "@/lib/notifications/read-service";

const mock = vi.hoisted(() => ({ context: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/notifications/server-context", () => ({ getNotificationRecipientContext: mock.context }));
vi.mock("@/lib/notifications/read-service", () => ({
  setNotificationSnooze: mock.update,
  NotificationAccessError: class extends Error {},
}));

const route = (body: unknown) => PATCH(new Request("http://localhost/api/notifications/id/snooze",
  { method: "PATCH", body: JSON.stringify(body) }) as never, { params: Promise.resolve({ notificationId: "id" }) });

beforeEach(() => {
  vi.resetAllMocks();
  mock.context.mockResolvedValue({ tenantId: "club-a", userId: "user-a" });
  mock.update.mockResolvedValue(undefined);
});

it("requires the live recipient context before writing", async () => {
  mock.context.mockResolvedValue(null);
  expect((await route({ duration: "hour" })).status).toBe(401);
  expect(mock.update).not.toHaveBeenCalled();
});

it("rejects unknown or missing durations", async () => {
  expect((await route({ duration: "forever" })).status).toBe(400);
  expect((await route(null)).status).toBe(400);
  expect(mock.update).not.toHaveBeenCalled();
});

it("ignores supplied tenant and user identity and masks unavailable notifications", async () => {
  expect((await route({ duration: "day", tenantId: "club-b", userId: "user-b" })).status).toBe(200);
  expect(mock.update).toHaveBeenCalledWith("club-a", "user-a", "id", "day");
  mock.update.mockRejectedValue(new NotificationAccessError());
  expect((await route({ duration: "clear" })).status).toBe(404);
});
