// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notificationTabToken, NOTIFICATIONS_CHANGED, notifyInboxChanged } from "../notification-read-state";
import { watchInboxInvalidation, watchNotificationSummary } from "../notification-refresh";

class FakeBroadcastChannel {
  static channels: FakeBroadcastChannel[] = [];
  private listener?: (event: MessageEvent) => void;
  closed = false;
  constructor(readonly name: string) { FakeBroadcastChannel.channels.push(this); }
  addEventListener(_name: string, listener: (event: MessageEvent) => void) { this.listener = listener; }
  postMessage(data: unknown) {
    for (const channel of FakeBroadcastChannel.channels) {
      if (channel !== this && !channel.closed && channel.name === this.name) channel.emit(data);
    }
  }
  emit(data: unknown) { this.listener?.(new MessageEvent("message", { data })); }
  close() { this.closed = true; }
}
let hidden = false, connected = true;
let cleanup: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  FakeBroadcastChannel.channels = [];
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
  hidden = false; connected = true;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => connected);
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => {
  cleanup.forEach(stop => stop()); cleanup = [];
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});
it("refreshes the full inbox once for a burst of other-tab invalidations but never for its own writes", async () => {
  const refresh = vi.fn();
  cleanup.push(watchInboxInvalidation(refresh));
  notifyInboxChanged();
  notifyInboxChanged("inbox");
  await vi.advanceTimersByTimeAsync(200);
  expect(refresh).not.toHaveBeenCalled();
  const channel=FakeBroadcastChannel.channels[0];
  channel.emit({kind:"summary",source:"another-tab"});
  channel.emit({kind:"summary",source:"another-tab"});
  channel.emit({kind:"inbox",source:"another-tab"});
  await vi.advanceTimersByTimeAsync(99);
  expect(refresh).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(refresh).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(refresh).toHaveBeenCalledOnce();
});
it("keeps invalidation pending when hidden or disconnected and cancels it on cleanup",async()=>{
  const refresh=vi.fn(),stop=watchInboxInvalidation(refresh);
  cleanup.push(stop);
  const channel=FakeBroadcastChannel.channels[0];
  hidden=true;
  channel.emit({kind:"summary",source:"other"});
  await vi.advanceTimersByTimeAsync(200);
  expect(refresh).not.toHaveBeenCalled();
  hidden=false; connected=false;
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(200);
  expect(refresh).not.toHaveBeenCalled();
  connected=true;
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(100);
  expect(refresh).toHaveBeenCalledOnce();
  channel.emit("invalidate");
  stop();
  await vi.advanceTimersByTimeAsync(200);
  expect(refresh).toHaveBeenCalledOnce();
});
it("keeps inbox-only subscription changes out of the badge and accepts legacy invalidations",async()=>{
  const refresh=vi.fn(async()=>{});
  cleanup.push(watchNotificationSummary(refresh,false));
  const channel=FakeBroadcastChannel.channels[0];
  channel.emit({kind:"inbox",source:"other"});
  channel.emit({kind:"summary",source:notificationTabToken()});
  await vi.advanceTimersByTimeAsync(200);
  expect(refresh).not.toHaveBeenCalled();
  channel.emit("invalidate");
  await vi.advanceTimersByTimeAsync(100);
  expect(refresh).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(refresh).toHaveBeenCalledOnce();
});
