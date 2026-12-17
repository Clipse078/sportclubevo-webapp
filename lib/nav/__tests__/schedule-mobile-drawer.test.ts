// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { scheduleMobileDrawer } from "../schedule-mobile-drawer";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup() {
  vi.useFakeTimers();
  vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const idle = vi.fn(() => 42);
  const cancel = vi.fn();
  vi.stubGlobal("requestIdleCallback", idle);
  vi.stubGlobal("cancelIdleCallback", cancel);
  return { idle, cancel, warm: vi.fn() };
}

it("waits for load plus quiet time and an idle slot", () => {
  const { warm, idle } = setup();
  const stop = scheduleMobileDrawer(warm);
  vi.advanceTimersByTime(5000);
  expect(idle).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("load"));
  vi.advanceTimersByTime(2499);
  expect(idle).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(warm).not.toHaveBeenCalled();
  vi.mocked(window.requestIdleCallback).mock.calls[0][0]({} as IdleDeadline);
  expect(warm).toHaveBeenCalledOnce();
  stop?.();
});

it("cancels idle work on unmount", () => {
  const { warm, cancel } = setup();
  const stop = scheduleMobileDrawer(warm);
  window.dispatchEvent(new Event("load"));
  vi.advanceTimersByTime(2500);
  stop?.();
  expect(cancel).toHaveBeenCalledWith(42);
});

it("skips a background tab even after the idle slot was requested", () => {
  const { warm } = setup();
  const stop = scheduleMobileDrawer(warm);
  window.dispatchEvent(new Event("load"));
  vi.advanceTimersByTime(2500);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  vi.mocked(window.requestIdleCallback).mock.calls[0][0]({} as IdleDeadline);
  expect(warm).not.toHaveBeenCalled();
  stop?.();
});
