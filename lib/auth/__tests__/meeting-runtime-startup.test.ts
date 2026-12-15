import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "../../../instrumentation";

const prepare = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ preparePreviewEngine: prepare }));

afterEach(() => {
  vi.unstubAllEnvs();
  prepare.mockReset();
});

describe("meeting runtime startup trial", () => {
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
    expect(prepare).toHaveBeenCalledTimes(expected);
  });
});
