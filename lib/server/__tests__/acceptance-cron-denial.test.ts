/// <reference types="vite/client" />
// Actual route denial in synthetic Acceptance. No hosted URL, credentials or workers.
// This test is deliberately separate from the existing provider-level unit tests.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import manifest from "../../../vercel.json";

const io = vi.hoisted(() => ({
  prismaAccess: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: new Proxy({}, {
    get(_target, key) {
      // Reject immediately if a cron attempts data access.
      io.prismaAccess(key);
      throw new Error("Unexpected disposable-test database access");
    },
  }),
}));

const routes = import.meta.glob<{ GET: (request: NextRequest) => Promise<Response> }>(
  "../../../app/api/cron/*/route.ts",
);
const secret = "fictional-cron-secret-not-hosted";

describe("Every configured scheduled route fails closed in Acceptance", () => {
  beforeEach(() => {
    vi.stubEnv("APP_ENV", "acceptance");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_TARGET_ENV", "acceptance");
    vi.stubEnv("ACCEPTANCE_ENABLED_EXTERNAL_PROVIDERS", "");
    vi.stubEnv("CRON_SECRET", secret);
    // Even a mistakenly attempted database/transport call cannot reach real services.
    vi.stubEnv("DATABASE_URL", "postgresql://disposable:disposable@127.0.0.1:1/sce_build?connect_timeout=1");
    vi.stubGlobal("fetch", io.fetch.mockRejectedValue(new Error("Outbound prohibited in synthetic cron test")));
    io.prismaAccess.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  const cases = manifest.crons.flatMap(({ path }) => [
    { path, allowlist: "", scenario: "no provider opt-in" },
    { path, allowlist: "resend,workspace-blob", scenario: "unrelated provider opt-in" },
  ]);
  it.each(cases)("$path rejects copied credentials with $scenario", async ({ path, allowlist }) => {
    vi.stubEnv("ACCEPTANCE_ENABLED_EXTERNAL_PROVIDERS", allowlist);
    const load = routes[`../../../app${path}/route.ts`];
    expect(load, "Every deployed schedule must have a server handler").toBeDefined();
    const { GET } = await load();
    const response = await GET(new NextRequest("http://127.0.0.1" + path, {
      headers: { authorization: "Bearer " + secret },
    }));
    expect(response.status).toBe(401);
    expect(io.prismaAccess).not.toHaveBeenCalled();
    expect(io.fetch).not.toHaveBeenCalled();
  });
});
