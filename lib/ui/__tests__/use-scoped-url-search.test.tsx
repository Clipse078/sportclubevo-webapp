/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useScopedUrlSearch } from "../use-scoped-url-search";

afterEach(() => { vi.useRealTimers(); });

describe("scoped URL search", () => {
  it("preserves the newer draft when the previous query arrives", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ scope, server }) => useScopedUrlSearch(scope, server, 320, send),
      { initialProps: { scope: "week-a", server: "" } },
    );
    act(() => result.current.schedule("first"));
    act(() => { vi.advanceTimersByTime(320); });
    expect(send).toHaveBeenCalledWith("first");
    act(() => result.current.schedule("second"));
    rerender({ scope: "week-a", server: "first" });
    expect(result.current.draft).toBe("second");
    act(() => { vi.advanceTimersByTime(320); });
    expect(send).toHaveBeenLastCalledWith("second");
    rerender({ scope: "week-a", server: "second" });
    expect(result.current.draft).toBe("second");
  });

  it("cancels the previous scope, reset, and browser back before debounce", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ scope, server }) => useScopedUrlSearch(scope, server, 320, send),
      { initialProps: { scope: "week-a", server: "" } },
    );
    act(() => result.current.schedule("old"));
    rerender({ scope: "week-b", server: "current" });
    expect(result.current.draft).toBe("current");
    act(() => { vi.advanceTimersByTime(320); });
    expect(send).not.toHaveBeenCalled();
    act(() => result.current.schedule("cancelled"));
    act(() => result.current.cancel(""));
    act(() => { vi.advanceTimersByTime(320); });
    expect(result.current.draft).toBe("");
    expect(send).not.toHaveBeenCalled();
    act(() => result.current.schedule("back"));
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    act(() => { vi.advanceTimersByTime(320); });
    expect(send).not.toHaveBeenCalled();
    expect(result.current.draft).toBe("current");
  });
});
