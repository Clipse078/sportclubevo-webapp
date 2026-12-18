import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ isolated: false, scope: 0 }));
vi.mock("@/lib/db/preview-capacity", () => ({ startupTimingPreview: () => state.isolated }));
// Simulate separate React server-render scopes, without reusing their timings.
vi.mock("react", () => ({
  cache: (create: () => unknown) => {
    const scopes = new Map<number, unknown>();
    return () => {
      if (!scopes.has(state.scope)) scopes.set(state.scope, create());
      return scopes.get(state.scope);
    };
  },
}));

import { dashboardPhase, dashboardStartup, startDashboardAuthTimer } from "../preview-startup";

afterEach(() => {
  state.scope++;
  state.isolated = false;
  vi.unstubAllGlobals();
});

describe("Dashboard startup attribution", () => {
  it("exposes no preview diagnostics outside the isolated environment", () => {
    expect(startDashboardAuthTimer()).toBeUndefined();
    expect(dashboardPhase()).toBeUndefined();
    expect(dashboardStartup()).toBeUndefined();
  });

  it("keeps overlapping setup spans distinct and labels reused connections", () => {
    state.isolated = true;
    let time = 100;
    const marks: Record<string, number> = {
      "sce-runtime-registered": 30, "sce-pool-start": 102, "sce-pool-connected": 164,
      "sce-client-start": 110, "sce-client-ready": 140, "sce-engine-ready": 170,
    };
    vi.stubGlobal("performance", {
      now: () => time,
      getEntriesByName: (name: string) => [{ startTime: marks[name] }],
    });
    const done = startDashboardAuthTimer();
    time = 200;
    done?.();
    time = 222;
    expect(JSON.parse(dashboardStartup()!)).toEqual({
      adapterImport: null, poolFromRegister: 72, connectionReadyFromAuth: 64,
      instanceAgeAtAuth: 100, poolStartFromAuth: 2, firstClientFromAuth: 10,
      register: 30, registerToAuth: 70, firstPool: true, poolConnect: 62,
      clientInit: 30, engine: 30, auth: 100, greeting: 122,
    });
    state.scope++;
    const next = startDashboardAuthTimer();
    time += 8;
    next?.();
    expect(JSON.parse(dashboardStartup()!)).toMatchObject({ firstPool: false, auth: 8 });
  });

  it("does not present missing samples as zero", () => {
    state.isolated = true;
    expect(JSON.parse(dashboardStartup()!)).toMatchObject({
      firstPool: false, poolConnect: null, clientInit: null, engine: null,
    });
  });
});
