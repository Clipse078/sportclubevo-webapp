// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchNotificationSummary } from "../notification-refresh";
import { NOTIFICATIONS_CHANGED, notificationTabToken, updateNotificationReadState } from "../notification-read-state";

let stop = () => {};
let hidden = false;
let online = true;
let focused = true;
let channels: Channel[];
class Channel extends EventTarget {
  closed = false;
  constructor() { super(); channels.push(this); }
  close() { this.closed = true; }
  postMessage(data: unknown) {
    for (const peer of channels) if (peer !== this && !peer.closed) {
      peer.dispatchEvent(new MessageEvent("message", {data}));
    }
  }
}
beforeEach(() => {
  hidden=false; online=true; focused=true; channels=[];
  vi.useFakeTimers();
  vi.stubGlobal("BroadcastChannel", Channel);
  vi.spyOn(document,"hidden","get").mockImplementation(()=>hidden);
  vi.spyOn(navigator,"onLine","get").mockImplementation(()=>online);
  vi.spyOn(document,"hasFocus").mockImplementation(()=>focused);
});
afterEach(() => {
  stop(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});
const tick = (ms=100) => vi.advanceTimersByTimeAsync(ms);

it("refreshes a remote assignment and then a read from another tab", async () => {
  let badge=2;
  let count=3;
  stop=watchNotificationSummary(async()=>{badge=count;},true);
  await tick(30_000);
  expect(badge).toBe(3);
  count=2;
  new Channel().postMessage("invalidate");
  await tick();
  expect(badge).toBe(2);
});

it("rechecks focus at the timer boundary even if the browser omits blur", async () => {
  const refresh=vi.fn(async()=>{});
  stop=watchNotificationSummary(refresh,true);
  focused=false;
  await tick(30_000);
  expect(refresh).not.toHaveBeenCalled();
  focused=true;
  window.dispatchEvent(new Event("focus"));
  await tick();
  expect(refresh).toHaveBeenCalledOnce();
});

it("does not poll by default and coalesces return events", async () => {
  const refresh=vi.fn(async()=>{});
  stop=watchNotificationSummary(refresh,false);
  await tick(120_000);
  expect(refresh).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("focus"));
  document.dispatchEvent(new Event("visibilitychange"));
  await tick();
  expect(refresh).toHaveBeenCalledTimes(1);
});

it("pauses background and offline work and removes listeners on unmount", async () => {
  const refresh=vi.fn(async()=>{});
  stop=watchNotificationSummary(refresh,true);
  hidden=true;
  document.dispatchEvent(new Event("visibilitychange"));
  await tick(60_000);
  hidden=false; online=false;
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
  await tick();
  expect(refresh).not.toHaveBeenCalled();
  online=true;
  window.dispatchEvent(new Event("online"));
  await tick();
  focused=false;
  window.dispatchEvent(new Event("blur"));
  await tick(60_000);
  stop();
  window.dispatchEvent(new Event("focus"));
  await tick();
  expect(channels[0].closed).toBe(true);
  expect(refresh).toHaveBeenCalledTimes(1);
});

it("only broadcasts an invalidation after a successful change", async () => {
  const send=vi.spyOn(Channel.prototype,"postMessage");
  const readAt = "2027-01-01T09:00:00.000Z";
  const redirected = Response.json({ ok: true });
  Object.defineProperty(redirected, "redirected", { value: true });
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: "Unauthorized" }, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ error: "Not found" }, { status: 404 }))
    .mockResolvedValueOnce(redirected)
    .mockResolvedValueOnce(Response.json({ ok: true, readAt, updatedAt: readAt }))
    .mockResolvedValueOnce(Response.json({ updated: 1 }));
  vi.stubGlobal("fetch", fetchMock);
  const change = { id: "private-id", read: true };
  await expect(updateNotificationReadState()).rejects.toThrow("Notification update failed");
  await expect(updateNotificationReadState(change)).rejects.toThrow("Notification update failed");
  await expect(updateNotificationReadState(change)).rejects.toThrow("Notification update failed");
  expect(send).not.toHaveBeenCalled();
  await expect(updateNotificationReadState(change)).resolves.toEqual({ readAt, updatedAt: readAt });
  expect(fetchMock).toHaveBeenNthCalledWith(4, "/api/notifications/private-id/read", {
    method: "PATCH", keepalive: true, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ read: true }),
  });
  expect(send).toHaveBeenCalledExactlyOnceWith({ kind: "summary", source: notificationTabToken() });
  send.mockClear();
  await expect(updateNotificationReadState()).resolves.toBeNull();
  expect(fetchMock).toHaveBeenNthCalledWith(5, "/api/notifications/mark-all-read", { method: "POST" });
  expect(send).toHaveBeenCalledExactlyOnceWith({ kind: "summary", source: notificationTabToken() });
});

it("queues a single follow-up for changes during a pending refresh", async () => {
  let finish=()=>{};
  const refresh=vi.fn(()=>new Promise<void>(resolve=>{finish=resolve;}));
  stop=watchNotificationSummary(refresh,false);
  window.dispatchEvent(new Event("focus"));
  await tick();
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
  await tick();
  expect(refresh).toHaveBeenCalledTimes(1);
  finish();
  await tick(200);
  expect(refresh).toHaveBeenCalledTimes(2);
  finish();
});
