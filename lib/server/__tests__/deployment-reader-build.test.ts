import { afterEach, expect, it, vi } from "vitest";

const generate = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ execFileSync: generate }));
vi.mock("dotenv/config", () => ({}));
vi.mock("@/lib/server/deployment-preflight", () => ({
  runDeploymentPreflight: () => ({ violations: [] }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
  generate.mockClear();
});

it.each(["preview", "production"])("runs the generator before successful exit only in isolated Preview (%s)", async (target) => {
  vi.spyOn(process, "exit").mockImplementation(() => { throw new Error("early exit"); });
  vi.stubEnv("VERCEL_ENV", target);
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "codex/sce-vereinsentwicklung-workspace");
  vi.stubEnv("SCE_STREAM_SHELL_TRIAL", "1");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "PREVIEW");
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", "synthetic");
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "synthetic");
  vi.stubEnv("SCE_CAPACITY_TRIAL", "0");
  vi.stubEnv("SCE_MEETING_READER", "0");

  await import("../../../scripts/deployment-preflight");
  expect(generate).toHaveBeenCalledTimes(target === "preview" ? 1 : 0);
  if (target === "preview") {
    expect(generate).toHaveBeenCalledWith(process.execPath, ["scripts/qa/generate-meeting-reader.mjs"], { stdio: "inherit" });
  }
});
