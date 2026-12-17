import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { register } from "../../../instrumentation";

const startPool = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/runtime-pool", () => ({ startPreviewPool: startPool }));
const prepare = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ preparePreviewEngine: prepare }));

beforeEach(() => {
  vi.stubEnv("SCE_CAPACITY_TRIAL", "1");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "PREVIEW");
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", "synthetic");
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "synthetic");
  vi.stubEnv("VERCEL_REGION", "");
  vi.stubEnv("NEXT_PHASE", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  prepare.mockReset();
  startPool.mockReset();
});

describe("meeting runtime startup trial", () => {
  it("starts one handshake before engine preparation without blocking registration", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("VERCEL_REGION", "fra1");
    vi.stubEnv("SCE_EARLY_ENGINE", "1");
    expect(register()).toBeUndefined();
    await vi.dynamicImportSettled();
    expect(startPool).toHaveBeenCalledOnce();
    expect(prepare).toHaveBeenCalledOnce();
    expect(startPool.mock.invocationCallOrder[0]).toBeLessThan(prepare.mock.invocationCallOrder[0]!);
  });

  it.each([
    ["SCE_DATA_DATABASE_FINGERPRINT", "synthetic", 1],
    ["SCE_DATA_DATABASE_FINGERPRINT", "other", 0],
    ["SCE_DATA_ENVIRONMENT", "LIVE", 0],
    ["SCE_CAPACITY_TRIAL", "0", 0],
    ["NEXT_PHASE", "phase-production-build", 0],
  ] as const)("Vercel region without AWS metadata, %s=%s", async (key, value, expected) => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("VERCEL_REGION", "fra1");
    vi.stubEnv("AWS_LAMBDA_FUNCTION_NAME", "");
    vi.stubEnv("SCE_EARLY_ENGINE", "1");
    vi.stubEnv(key, value);
    expect(register()).toBeUndefined();
    await vi.dynamicImportSettled();
    expect(startPool).toHaveBeenCalledTimes(expected);
    expect(prepare).toHaveBeenCalledTimes(expected);
  });

  it.each([
    ["production", "nodejs", "function", "1", 0],
    ["preview", "edge", "function", "1", 0],
    ["preview", "nodejs", "", "1", 0],
    ["preview", "nodejs", "function", "0", 0],
    ["preview", "nodejs", "function", "1", 1],
  ] as const)("environment %s runtime %s function %s flag %s", async (env, runtime, name, flag, expected) => {
    vi.stubEnv("VERCEL_ENV", env);
    vi.stubEnv("NEXT_RUNTIME", runtime);
    vi.stubEnv("AWS_LAMBDA_FUNCTION_NAME", name);
    vi.stubEnv("SCE_EARLY_ENGINE", flag);
    expect(register()).toBeUndefined();
    await vi.dynamicImportSettled();
    expect(startPool).toHaveBeenCalledTimes(expected);
    expect(prepare).toHaveBeenCalledTimes(expected);
  });
});
