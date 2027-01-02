import { beforeEach, describe, expect, it, vi } from "vitest";
import { toPersonalDashboardSectionContext } from "../sections/ClubDashboardSectionContext";
import { loadPersonalDashboardProgrammeSection, loadPersonalDashboardWorkSection, loadPersonalDashboardSecondarySection } from "@/lib/dashboard/personal-dashboard-section-loaders";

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
  beforeEach(() => vi.resetAllMocks());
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

  it("does not wait for secondary news in read-model mode", async () => {
    mocks.enabled.mockReturnValue(true);
    let finishNews!: (value: typeof news) => void;
    mocks.news.mockImplementation(() => new Promise(resolve => { finishNews = resolve; }));
    const secondaryPromise = loadPersonalDashboardSecondarySection(props);
    mocks.core.mockResolvedValue({
      programmeFeedGroups: [], programmeSupported: true, programmeItems: [],
      calendarMonthParam: "2027-01", calendarNavigation: {},
      personalAttention: { authorized: true }, personalTasksAvailable: true, personalTaskPreview: [],
    });
    expect(await loadPersonalDashboardProgrammeSection(props)).toMatchObject({ programmeSupported: true });
    expect(await loadPersonalDashboardWorkSection(props)).toMatchObject({ tasks: { authorized: true } });
    expect(mocks.core).toHaveBeenCalledWith(expect.objectContaining({ deferSecondary: true, tenantId: props.tenantId, userId: props.userId, actor: props.actor }));
    expect(mocks.news).toHaveBeenCalledOnce();
    expect(mocks.news).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: props.tenantId, actor: props.actor, fmtCfg: props.fmtCfg,
    }));
    finishNews(news);
    expect(await secondaryPromise).toEqual(news);
  });

  it("rejects a foreign actor before secondary or primary reads", async () => {
    await expect(loadPersonalDashboardSecondarySection({
      ...props, actor: { ...props.actor, tenantId: "foreign-club" },
    })).rejects.toThrow("Secondary dashboard actor tenant mismatch");
    expect(mocks.core).not.toHaveBeenCalled();
    expect(mocks.news).not.toHaveBeenCalled();
  });

  it("passes each tenant and actor to independent secondary reads", async () => {
    mocks.enabled.mockReturnValue(true);
    mocks.news.mockResolvedValue(news);
    const other = { ...props, tenantId: "other-club", userId: "other-user",
      actor: { tenantId: "other-club", userId: "other-user", permissionKeys: [] } };
    await Promise.all([loadPersonalDashboardSecondarySection(props), loadPersonalDashboardSecondarySection(other)]);
    expect(mocks.core).not.toHaveBeenCalled();
    expect(mocks.news).toHaveBeenNthCalledWith(1, expect.objectContaining({ tenantId: props.tenantId, actor: props.actor }));
    expect(mocks.news).toHaveBeenNthCalledWith(2, expect.objectContaining({ tenantId: other.tenantId, actor: other.actor }));
  });
});
