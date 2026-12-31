import { afterEach, expect, it, vi } from "vitest";
import { allowRoutePrefetch } from "../route-prefetch-policy";

afterEach(() => { vi.unstubAllGlobals(); });

it.each([
  [undefined, true],
  [{ saveData: true, effectiveType: "4g" }, false],
  [{ effectiveType: "2g" }, false],
  [{ effectiveType: "slow-2g" }, false],
  [{ effectiveType: "3g" }, false],
  [{ effectiveType: "4g", downlink: 1.5 }, false],
  [{ effectiveType: "4g", downlink: 0 }, true],
  [{ effectiveType: "4g", downlink: 2 }, true],
  [{ effectiveType: "4g" }, true],
] as const)("checks current network preferences for %j", (connection, allowed) => {
  vi.stubGlobal("navigator", { connection });
  expect(allowRoutePrefetch()).toBe(allowed);
});

it("fails closed without a browser", () => {
  vi.stubGlobal("navigator", undefined);
  expect(allowRoutePrefetch()).toBe(false);
});
