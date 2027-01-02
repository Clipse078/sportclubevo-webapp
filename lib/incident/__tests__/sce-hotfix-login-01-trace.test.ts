import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ headers: vi.fn() }));
vi.mock("next/headers", () => ({ headers: mock.headers }));

describe("sce-hotfix-login-01-trace ledger", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    mock.headers.mockReset();
    mock.headers.mockResolvedValue(new Headers({"x-request-id": "fixture-request"}));
    process.env.SCE_HOTFIX_LOGIN_01_TRACE = "1";
    process.env.VERCEL_ENV = "development";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("records duplicate probes within one request", async () => {
    const trace = await import("@/lib/incident/sce-hotfix-login-01-trace");
    trace.resetSceHotfixLogin01TraceForTests();

    trace.recordSceHotfixLogin01DuplicateProbe("getActiveTenant()");
    trace.recordSceHotfixLogin01DuplicateProbe("getActiveTenant()");

    const state = trace.getSceHotfixLogin01TraceStateForTests();
    expect(state.duplicateProbeCounts["getActiveTenant()"]).toBe(2);
  });

  it("classifies request metadata without throwing when store is active", async () => {
    const trace = await import("@/lib/incident/sce-hotfix-login-01-trace");
    trace.resetSceHotfixLogin01TraceForTests();
    trace.logSceHotfixLogin01Milestone("T0_REQUEST");
    const state = trace.getSceHotfixLogin01TraceStateForTests();
    expect(state.milestones).toContain("T0_REQUEST");
  });

  it("keeps the trace across the actual awaited work and restores its parent", async () => {
    const trace = await import("@/lib/incident/sce-hotfix-login-01-trace");
    const { getSceHotfixLogin01TraceStore } = await import("@/lib/incident/sce-hotfix-login-01-trace-store");
    expect(getSceHotfixLogin01TraceStore()).toBeNull();
    const result = await trace.withSceHotfixLogin01DashboardTrace(async () => {
      const store = getSceHotfixLogin01TraceStore();
      expect(store?.correlationId).toBe("fixture-request");
      await trace.runWithSceHotfixLogin01Trace("test-read", async () => {
        await Promise.resolve();
        trace.recordSceHotfixLogin01DuplicateProbe("fixture");
        await trace.withSceHotfixLogin01DashboardTrace(async () => {
          expect(getSceHotfixLogin01TraceStore()).toBe(store);
          trace.logSceHotfixLogin01Milestone("AFTER_AWAIT");
        });
      });
      expect(store?.wallClockSpans.map(span => span.step)).toContain("test-read");
      expect(store?.milestones.map(m => m.id)).toEqual(["T0_REQUEST", "AFTER_AWAIT"]);
      expect(store?.duplicateProbeCounts.get("fixture")).toBe(1);
      return "done";
    });
    expect(result).toBe("done");
    expect(getSceHotfixLogin01TraceStore()).toBeNull();
  });

  it("isolates concurrent requests, including a failing operation", async () => {
    const trace = await import("@/lib/incident/sce-hotfix-login-01-trace");
    const { getSceHotfixLogin01TraceStore } = await import("@/lib/incident/sce-hotfix-login-01-trace-store");
    mock.headers
      .mockResolvedValueOnce(new Headers({"x-request-id": "fixture-A"}))
      .mockResolvedValueOnce(new Headers({"x-request-id": "fixture-B"}));
    const go = (label: string) => trace.withSceHotfixLogin01DashboardTrace(async () => {
      const store = getSceHotfixLogin01TraceStore();
      await new Promise(resolve => setTimeout(resolve, 1));
      expect(getSceHotfixLogin01TraceStore()).toBe(store);
      expect(store?.correlationId).toBe(label);
      trace.logSceHotfixLogin01Milestone(label);
      expect(store?.milestones.map(m => m.id)).toEqual(["T0_REQUEST", label]);
      if (label === "fixture-A") throw new Error("synthetic failure");
      return store?.correlationId;
    });
    const result = await Promise.allSettled([go("fixture-A"), go("fixture-B")]);
    expect(result[0]).toMatchObject({ status: "rejected", reason: new Error("synthetic failure") });
    expect(result[1]).toEqual({ status: "fulfilled", value: "fixture-B" });
    expect(getSceHotfixLogin01TraceStore()).toBeNull();
  });

  it("does not emit arbitrary header values or error text", async () => {
    const trace = await import("@/lib/incident/sce-hotfix-login-01-trace");
    mock.headers.mockResolvedValue(new Headers({
      "x-request-id": "private@example.invalid", accept: "private@example.invalid",
    }));
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(trace.withSceHotfixLogin01DashboardTrace(() =>
      trace.runWithSceHotfixLogin01Trace("fixture-read", async () => {
        throw new Error("private@example.invalid");
      }),
    )).rejects.toThrow("private@example.invalid");
    expect(JSON.stringify([...info.mock.calls, ...error.mock.calls])).not.toContain("private@example.invalid");
    expect(error.mock.calls[0][0]).toContain("phase=failure errorKind=error");
  });

  it("does not read headers or establish trace state when disabled", async () => {
    process.env.SCE_HOTFIX_LOGIN_01_TRACE = "0";
    const trace = await import("@/lib/incident/sce-hotfix-login-01-trace");
    const { getSceHotfixLogin01TraceStore } = await import("@/lib/incident/sce-hotfix-login-01-trace-store");
    expect(await trace.withSceHotfixLogin01DashboardTrace(async () => {
      expect(getSceHotfixLogin01TraceStore()).toBeNull();
      return 42;
    })).toBe(42);
    expect(mock.headers).not.toHaveBeenCalled();
  });
});
