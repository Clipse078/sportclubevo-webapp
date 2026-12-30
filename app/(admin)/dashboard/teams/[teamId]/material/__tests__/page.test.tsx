import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TeamMaterialPage from "../page";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), cockpit: vi.fn(), read: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/teams/team-cockpit-layout", () => ({ requireTeamCockpitAccess: mocks.cockpit }));
vi.mock("@/lib/club-operations/team-inventory-reader", () => ({ readCockpitTeamInventory: mocks.read }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/club-operations/mutation-authority", () => ({ currentOperationAuthority: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw Error("denied"); } }));

const props = { params: Promise.resolve({ teamId: "alpha-team" }), searchParams: Promise.resolve({ seite: "2" }) };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "own" } });
  mocks.cockpit.mockResolvedValue({ viewerId: "own", tenantId: "alpha", tenant: { timezone: "Europe/Zurich" } });
  mocks.read.mockResolvedValue({ ok: true, group: null });
});
describe("team Material direct route", () => {
  it("denies foreign and impersonated viewers before requesting any material", async () => {
    for (const user of [{ id: "different" }, { id: "own", isImpersonating: true }, { id: "own", actorUserId: "other" }]) {
      mocks.auth.mockResolvedValueOnce({ user });
      await expect(TeamMaterialPage(props)).rejects.toThrow("denied");
    }
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("denies a revoked material or team scope, independent of visible navigation", async () => {
    mocks.read.mockResolvedValueOnce(null);
    await expect(TeamMaterialPage(props)).rejects.toThrow("denied");
  });
  it("binds the exact current cockpit tenant, actor and requested team", async () => {
    const html = renderToStaticMarkup(await TeamMaterialPage(props));
    expect(mocks.cockpit).toHaveBeenCalledWith("alpha-team");
    expect(mocks.read).toHaveBeenCalledWith({ tenantId: "alpha", userId: "own", teamId: "alpha-team", today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(html).toContain("Materialverwaltung");
    expect(html).toContain("sicht=teams&amp;team=alpha-team");
  });
});
