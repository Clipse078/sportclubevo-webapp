import { describe, expect, it, vi } from "vitest";
import { toPersonalDashboardSectionContext } from "../sections/ClubDashboardSectionContext";
import { loadPersonalDashboardSecondarySection } from "@/lib/dashboard/personal-dashboard-section-loaders";

const mocks = vi.hoisted(() => ({
  core: vi.fn(), news: vi.fn(), enabled: vi.fn(),
}));
vi.mock("@/lib/dashboard/personal-command-center", () => ({
  getPersonalCommandCenterData: mocks.core,
  loadSecondarySnapshotSafe: mocks.news,
}));
vi.mock("@/lib/dashboard/read-model", () => ({ personalDashboardReadModelEnabled: mocks.enabled }));
vi.mock("@/lib/personal-agenda/load-personal-programme", () => ({ loadPersonalProgramme: vi.fn() }));
vi.mock("@/lib/dashboard/personal-attention", () => ({ loadDashboardPersonalWork: vi.fn() }));

const props = {
  tenantId: "test-club", userId: "test-user", tenantClubName: "Test", permissionKeys: [],
  fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" },
  actor: { userId: "test-user", tenantId: "test-club", permissionKeys: [] },
};
const news = { newsItems: [], activitySources: [] };
describe("Dashboard request reads", () => {
  it("shares identity between sibling props and creates a fresh key on another render", () => {
    const sectionContext = toPersonalDashboardSectionContext(props);
    expect(toPersonalDashboardSectionContext({ ...props, sectionContext })).toBe(sectionContext);
    expect(toPersonalDashboardSectionContext({ ...props })).not.toBe(sectionContext);
  });

  it("reads just the authorized news and activity in legacy mode", async () => {
    mocks.enabled.mockReturnValue(false);
    mocks.news.mockResolvedValue(news);
    expect(await loadPersonalDashboardSecondarySection(props)).toEqual(news);
    expect(mocks.core).not.toHaveBeenCalled();
    expect(mocks.news).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: props.tenantId, actor: props.actor, fmtCfg: props.fmtCfg,
    }));
  });

  it("reuses the core in read-model mode", async () => {
    mocks.news.mockClear();
    mocks.enabled.mockReturnValue(true);
    mocks.core.mockResolvedValue(news);
    expect(await loadPersonalDashboardSecondarySection(props)).toEqual(news);
    expect(mocks.core).toHaveBeenCalledOnce();
    expect(mocks.news).not.toHaveBeenCalled();
  });
});
