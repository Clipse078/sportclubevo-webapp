// @vitest-environment jsdom
import { render, cleanup } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import AccessRefresh, { notifyAccessChange, requestAccessRefresh } from "../AccessRefresh";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
let visibility = "visible";
beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockReset();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility as DocumentVisibilityState);
  vi.stubGlobal("BroadcastChannel", undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const tick = () => vi.advanceTimersByTime(200);
it("does not poll or refresh on startup and combines resume signals", () => {
  render(<AccessRefresh />);
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
  vi.advanceTimersByTime(60000);
  expect(refresh).not.toHaveBeenCalled();
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  window.dispatchEvent(new Event("online"));
  window.dispatchEvent(new Event("focus"));
  tick();
  expect(refresh).toHaveBeenCalledOnce();
});
it("defers hidden-tab work and cancels pending work on unmount", () => {
  const view = render(<AccessRefresh />);
  visibility = "hidden";
  window.dispatchEvent(new Event("online"));
  tick();
  expect(refresh).not.toHaveBeenCalled();
  visibility = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  tick();
  expect(refresh).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event("online"));
  view.unmount();
  tick();
  expect(refresh).toHaveBeenCalledOnce();
});
it("only sends an opaque signal, ignores unrelated messages and closes listeners", () => {
  const send = vi.fn(), close = vi.fn();
  let receive: (event: { data: string }) => void = () => {};
  vi.stubGlobal("BroadcastChannel", class {
    set onmessage(fn: typeof receive) { receive = fn; }
    postMessage = send;
    close = close;
  });
  const view = render(<AccessRefresh />);
  notifyAccessChange();
  expect(send).toHaveBeenCalledExactlyOnceWith("changed");
  receive({ data: "unexpected" });
  tick();
  expect(refresh).not.toHaveBeenCalled();
  receive({ data: "changed" });
  tick();
  expect(refresh).toHaveBeenCalledOnce();
  view.unmount();
  expect(close).toHaveBeenCalledTimes(2);
});

it("refreshes a visible session once at the database deadline, even with a skewed local clock", () => {
  vi.setSystemTime(new Date("2032-01-01T00:00:00Z"));
  render(<AccessRefresh expiresInMs={1200} />);
  vi.advanceTimersByTime(1199);
  expect(refresh).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  tick();
  expect(refresh).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(60000);
  expect(refresh).toHaveBeenCalledOnce();
});

it("replaces a stale timer and defers an expired hidden view until it becomes visible", () => {
  const view = render(<AccessRefresh expiresInMs={500} />);
  view.rerender(<AccessRefresh expiresInMs={1800} />);
  vi.advanceTimersByTime(1000);
  expect(refresh).not.toHaveBeenCalled();
  visibility = "hidden";
  vi.advanceTimersByTime(1000);
  expect(refresh).not.toHaveBeenCalled();
  visibility = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("online"));
  tick();
  expect(refresh).toHaveBeenCalledOnce();
  view.rerender(<AccessRefresh expiresInMs={1500} />);
  view.unmount();
  vi.advanceTimersByTime(3000);
  expect(refresh).toHaveBeenCalledOnce();
});

it("revalidates an already visible dashboard when its browser window regains focus", () => {
  render(<AccessRefresh />);
  window.dispatchEvent(new Event("focus"));
  tick();
  expect(refresh).toHaveBeenCalledOnce();
});


it("coalesces inbox invalidation with an already scheduled global resume refresh", () => {
  expect(requestAccessRefresh()).toBe(false);
  const view = render(<AccessRefresh />);
  window.dispatchEvent(new Event("focus"));
  vi.advanceTimersByTime(100);
  expect(requestAccessRefresh()).toBe(true);
  vi.advanceTimersByTime(50);
  expect(refresh).toHaveBeenCalledOnce();
  tick();
  expect(refresh).toHaveBeenCalledOnce();
  expect(requestAccessRefresh()).toBe(true);
  tick();
  expect(refresh).toHaveBeenCalledTimes(2);
  view.unmount();
  expect(requestAccessRefresh()).toBe(false);
});
