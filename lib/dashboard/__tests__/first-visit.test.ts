import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPersonalCommandCenterData } from "../personal-command-center";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const { read, build, queue, news, events, registrations } = vi.hoisted(() => ({
  read: vi.fn(), build: vi.fn(), queue: vi.fn(),
  news: vi.fn(), events: vi.fn(), registrations: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { newsArticle: { findMany: news }, event: { findMany: events }, registration: { findMany: registrations } },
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
const args = {
  ...scope, actor: null, fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, permissionKeys,
};
const load = () => getPersonalCommandCenterData(args);

describe("Dashboard first visit", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    news.mockResolvedValue([]);
    events.mockResolvedValue([]);
    registrations.mockResolvedValue([]);
    vi.stubEnv("SCE_PERF_DASHBOARD_02_SYNC_REBUILD", "1");
    read.mockResolvedValue({ status: "miss", reason: "not_found" });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("primary read does not query or expose secondary fields on a projection hit", async () => {
    read.mockResolvedValue({ status: "hit", data: {
      programmeSupported: true, newsItems: [{ id: "stale" }], activitySources: [{ id: "stale" }],
    } });
    const result = await getPersonalCommandCenterData({ ...args, deferSecondary: true });
    expect(result.programmeSupported).toBe(true);
    expect(result).toMatchObject({ newsItems: [], activitySources: [] });
    expect(read).toHaveBeenCalledWith(expect.objectContaining({ ...scope, permissionKeys }));
    expect(news).not.toHaveBeenCalled();
    expect(events).not.toHaveBeenCalled();
    expect(registrations).not.toHaveBeenCalled();
  });

  it("primary first visit preserves a live authorized retry without secondary queries", async () => {
    read.mockResolvedValueOnce({ status: "miss" })
      .mockResolvedValueOnce({ status: "hit", data: { programmeSupported: true } });
    expect((await getPersonalCommandCenterData({ ...args, deferSecondary: true })).programmeSupported).toBe(true);
    expect(read).toHaveBeenNthCalledWith(2, expect.objectContaining({ ...scope, permissionKeys }));
    expect(build).toHaveBeenCalledOnce();
    expect(queue).not.toHaveBeenCalled();
    expect(news).not.toHaveBeenCalled();
    expect(events).not.toHaveBeenCalled();
  });

  it("full aggregate still reads current scoped secondary data, not projection news", async () => {
    read.mockResolvedValue({ status: "hit", data: { programmeSupported: true, newsItems: [{ id: "stale" }] } });
    const result = await load();
    expect(result.newsItems).toEqual([]);
    expect(news).toHaveBeenCalledOnce();
    expect(news).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: scope.tenantId, status: "PUBLISHED" }) }));
    expect(events).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: scope.tenantId }) }));
    expect(registrations).not.toHaveBeenCalled();
  });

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
