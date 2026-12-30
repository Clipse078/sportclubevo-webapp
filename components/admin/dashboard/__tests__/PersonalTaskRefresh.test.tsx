// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PersonalTaskRefresh } from "../PersonalTaskRefresh";
import { notifyPersonalTaskChange, PERSONAL_TASK_CHANGE_CHANNEL } from "@/lib/tasks/notify-personal-task-change";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

let visible: DocumentVisibilityState;
let online: boolean;
const send = vi.fn();
const close = vi.fn();
const names: string[] = [];
let receiver: ((event: MessageEvent) => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockReset();
  send.mockReset();
  close.mockReset();
  names.length = 0;
  receiver = undefined;
  visible = "visible";
  online = true;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visible);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.stubGlobal("BroadcastChannel", class {
    constructor(name: string) { names.push(name); }
    postMessage = send;
    close = close;
    addEventListener(_event: string, fn: (event: MessageEvent) => void) { receiver = fn; }
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const signal = (data: unknown = "changed") => receiver?.(new MessageEvent("message", { data }));
const tick = () => vi.advanceTimersByTime(200);

it("only transmits a fixed invalidation signal, with no tenant, task, user or read-state payload", () => {
  notifyPersonalTaskChange();
  expect(names).toEqual([PERSONAL_TASK_CHANGE_CHANNEL]);
  expect(send).toHaveBeenCalledExactlyOnceWith("changed");
  expect(close).toHaveBeenCalledOnce();
});

it("coalesces successful cross-tab signals without a timer-based poll", () => {
  render(<PersonalTaskRefresh />);
  vi.advanceTimersByTime(60_000);
  expect(refresh).not.toHaveBeenCalled();
  signal({ taskId: "synthetic" });
  tick();
  expect(refresh).not.toHaveBeenCalled();
  signal();
  signal();
  signal();
  tick();
  expect(refresh).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(60_000);
  expect(refresh).toHaveBeenCalledOnce();
});

it("does not request hidden or offline views, and cancels a queued refresh after unmount", () => {
  const view = render(<PersonalTaskRefresh />);
  visible = "hidden";
  signal();
  tick();
  visible = "visible";
  online = false;
  signal();
  tick();
  online = true;
  signal();
  visible = "hidden";
  tick();
  expect(refresh).not.toHaveBeenCalled();
  visible = "visible";
  signal();
  view.unmount();
  tick();
  expect(refresh).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});

it("gracefully falls back to the existing focus/reconnect handling if the channel is unavailable", () => {
  vi.stubGlobal("BroadcastChannel", undefined);
  expect(() => notifyPersonalTaskChange()).not.toThrow();
  expect(() => render(<PersonalTaskRefresh />)).not.toThrow();
  tick();
  expect(refresh).not.toHaveBeenCalled();
});
