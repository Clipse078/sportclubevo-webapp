/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ImpersonationSafetyChrome from "../ImpersonationSafetyChrome";

let path = "/a";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("../ImpersonationBanner", () => ({ default: () => <div>Exit control</div> }));

const normal = { isImpersonating: false, actorDisplayName: "", effectiveDisplayName: "" };
const active = { ...normal, isImpersonating: true };
const get = vi.fn();
const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  path = "/a";
  vi.useFakeTimers();
  vi.stubGlobal("fetch", get.mockReset().mockImplementation(async () => Response.json(normal)));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("uses the server snapshot then coalesces rapid normal navigation with a trailing check", async () => {
  const view = render(<ImpersonationSafetyChrome initialState={normal} />);
  expect(get).not.toHaveBeenCalled();
  for (const next of ["/b", "/c", "/d"]) {
    path = next;
    view.rerender(<ImpersonationSafetyChrome initialState={normal} />);
    await flush();
  }
  expect(get).toHaveBeenCalledTimes(1);
  get.mockResolvedValueOnce(Response.json(active));
  await flush(3000);
  expect(get).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Exit control")).toBeTruthy();
});

it("keeps exit available through throttling and retries after Retry-After", async () => {
  get.mockResolvedValueOnce(Response.json({}, {status:429, headers:{"Retry-After":"5"}}));
  const view = render(<ImpersonationSafetyChrome initialState={active} />);
  await flush();
  path = "/b";
  view.rerender(<ImpersonationSafetyChrome initialState={active} />);
  await flush(4999);
  expect(get).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Exit control")).toBeTruthy();
  await flush(1);
  expect(get).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("Exit control")).toBeNull();
});

it("revalidates active sessions immediately and ignores late responses from an older route", async () => {
  let finish!: (r: Response) => void;
  get.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }));
  get.mockResolvedValueOnce(Response.json(active));
  const view = render(<ImpersonationSafetyChrome initialState={active} />);
  path = "/c";
  view.rerender(<ImpersonationSafetyChrome initialState={active} />);
  await flush();
  expect(get).toHaveBeenCalledTimes(2);
  finish(Response.json(normal));
  await flush();
  expect(screen.getByText("Exit control")).toBeTruthy();
});
