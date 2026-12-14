import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { register } from "../../../instrumentation";

const connect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { $connect: connect } }));

beforeEach(() => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "PREVIEW");
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", "synthetic");
  vi.stubEnv("DATABASE_URL", "synthetic");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  connect.mockReset();
});

it.each([
  ["NEXT_RUNTIME", "edge"],
  ["VERCEL_ENV", "production"],
  ["SCE_DATA_ENVIRONMENT", "STAGE"],
  ["SCE_ISOLATED_PREVIEW_FINGERPRINT", ""],
  ["DATABASE_URL", ""],
  ["NEXT_PHASE", "phase-production-build"],
])("skips startup when %s is %s", async (key, value) => {
  vi.stubEnv(key, value);
  register();
  await vi.dynamicImportSettled();
  expect(connect).not.toHaveBeenCalled();
});

it("starts the engine without waiting for a query", async () => {
  expect(register()).toBeUndefined();
  await vi.dynamicImportSettled();
  expect(connect).toHaveBeenCalledTimes(1);
});

it("does not disclose driver errors", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  connect.mockRejectedValueOnce(new Error("secret"));
  register();
  await vi.dynamicImportSettled();
  expect(warn).toHaveBeenCalledExactlyOnceWith("[sce-startup] engine unavailable");
});
