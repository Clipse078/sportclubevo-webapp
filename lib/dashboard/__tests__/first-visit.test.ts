import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPersonalCommandCenterData } from "../personal-command-center";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const { read, build, queue } = vi.hoisted(() => ({
  read: vi.fn(), build: vi.fn(), queue: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { newsArticle: { findMany: async () => [] }, event: { findMany: async () => [] } },
}));
vi.mock("@/lib/dashboard/read-model", () => ({
  personalDashboardLegacyAggregationAllowed: () => false,
  personalDashboardReadModelEnabled: () => true,
  buildDegradedPersonalCommandCenterData: () => ({ programmeSupported: false }),
  readPersonalDashboardProjection: read,
  schedulePersonalDashboardReadModelRebuild: queue,
}));
vi.mock("@/lib/dashboard/read-model/rebuild", () => ({ rebuildPersonalDashboardReadModel: build }));

const scope = { userId: "qa", tenantId: "club" };
const permissionKeys = [PERMISSIONS.MEETINGS_VIEW];
const load = () => getPersonalCommandCenterData({
  ...scope, actor: null, fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, permissionKeys,
});

describe("Dashboard first visit", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("SCE_PERF_DASHBOARD_02_SYNC_REBUILD", "1");
    read.mockResolvedValue({ status: "miss", reason: "not_found" });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("uses the authorized retry without a second rebuild", async () => {
    read.mockResolvedValueOnce({ status: "miss" })
      .mockResolvedValueOnce({ status: "hit", data: { programmeSupported: true } });
    expect((await load()).programmeSupported).toBe(true);
    expect(read).toHaveBeenNthCalledWith(2, expect.objectContaining({ ...scope, permissionKeys }));
    expect(build).toHaveBeenCalledTimes(1);
    expect(queue).not.toHaveBeenCalled();
  });

  it("retains the asynchronous default", async () => {
    vi.stubEnv("SCE_PERF_DASHBOARD_02_SYNC_REBUILD", undefined);
    expect((await load()).programmeSupported).toBe(false);
    expect(build).not.toHaveBeenCalled();
    expect(queue).toHaveBeenCalledWith(scope);
  });

  it("queues a retry on failure without returning unfiltered data", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    build.mockRejectedValueOnce(new Error("test error"));
    expect((await load()).programmeSupported).toBe(false);
    expect(warn).toHaveBeenCalled();
    expect(queue).toHaveBeenCalledWith(scope);
  });

  it("queues a retry when the second read still misses", async () => {
    expect((await load()).programmeSupported).toBe(false);
    expect(read).toHaveBeenCalledTimes(2);
    expect(queue).toHaveBeenCalledWith(scope);
  });
});
