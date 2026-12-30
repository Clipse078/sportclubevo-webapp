// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PersonalTaskRefresh } from "../PersonalTaskRefresh";
import { notifyPersonalTaskChange, PERSONAL_TASK_CHANGE_CHANNEL } from "@/lib/tasks/notify-personal-task-change";

const refresh = vi.hoisted(() => vi.fn());
const checkRevision = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dashboard/read-personal-task-revision",()=>({readPersonalTaskRevision:checkRevision}));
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
  checkRevision.mockReset().mockResolvedValue({status:"ok",revision:"initial"});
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

it("checks the exact revision once every four seconds and only refreshes on change",async()=>{
  const view=render(<PersonalTaskRefresh revision="initial"/>);
  await vi.advanceTimersByTimeAsync(3999);
  expect(checkRevision).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(checkRevision).toHaveBeenCalledOnce();
  expect(refresh).not.toHaveBeenCalled();
  checkRevision.mockResolvedValue({status:"ok",revision:"next"});
  await vi.advanceTimersByTimeAsync(4000);
  expect(refresh).toHaveBeenCalledOnce();
  view.rerender(<PersonalTaskRefresh revision="next"/>);
  await vi.advanceTimersByTimeAsync(8000);
  expect(refresh).toHaveBeenCalledOnce();
});
it("stops hidden/offline and does not overlap an in-flight check",async()=>{
  let finish:(value:unknown)=>void=()=>{};
  checkRevision.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  render(<PersonalTaskRefresh revision="initial"/>);
  await vi.advanceTimersByTimeAsync(4000);
  await vi.advanceTimersByTimeAsync(12000);
  expect(checkRevision).toHaveBeenCalledOnce();
  visible="hidden";document.dispatchEvent(new Event("visibilitychange"));
  finish({status:"ok",revision:"next"});
  await vi.advanceTimersByTimeAsync(12000);
  expect(refresh).not.toHaveBeenCalled();
  expect(checkRevision).toHaveBeenCalledOnce();
  visible="visible";online=false;document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(12000);
  expect(checkRevision).toHaveBeenCalledOnce();
  online=true;window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(4000);
  expect(checkRevision).toHaveBeenCalledTimes(2);
});
it("backs off on a failed read and stops on revoked scope",async()=>{
  checkRevision.mockResolvedValueOnce({status:"retry"}).mockResolvedValueOnce({status:"unavailable"});
  render(<PersonalTaskRefresh revision="initial"/>);
  await vi.advanceTimersByTimeAsync(4000);
  await vi.advanceTimersByTimeAsync(15999);
  expect(checkRevision).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(checkRevision).toHaveBeenCalledTimes(2);
  expect(refresh).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(60000);
  expect(checkRevision).toHaveBeenCalledTimes(2);
});
