// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import VeranstaltungenPage from "@/app/(admin)/dashboard/veranstaltungen/page";

const f = vi.hoisted(() => ({
  session: vi.fn(), events: vi.fn(), drafts: vi.fn(), menu: vi.fn(),
}));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: f.session }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: async () => ({ id: "club", name: "Club" }) }));
vi.mock("@/lib/events/club-events-service", () => ({ listClubEvents: f.events }));
vi.mock("@/lib/club-events/composer/list-composer-drafts-for-management", () => ({
  listClubEventComposerDraftsForManagementView: f.drafts,
}));
vi.mock("@/lib/sce/activity-create/build-activity-create-menu-props.server", () => ({ buildSceActivityCreateMenuProps: f.menu }));
vi.mock("@/lib/server/request-cache", () => ({ getTenantClubCrestUrlCached: async () => null }));
vi.mock("@/lib/planning-hub/admin-server-timing", () => ({ isScePerfTimingEnabled: () => false }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); } }));
vi.mock("@/components/ui/ToastProvider", () => ({ ToastProvider: "div" }));
vi.mock("@/components/admin/planning/PlanningActivitiesPageFrame", () => ({
  PlanningActivitiesPageFrame: "main", SceWorkspaceChrome: "section",
}));
vi.mock("@/components/admin/veranstaltungen/VeranstaltungenManagementWorkspace", () => ({ default: "div" }));
vi.mock("@/components/sce/activity-create/SceActivityCreateMenu", () => ({ default: "button" }));

const manager = { id: "reader", effectiveUserId: "reader", activeTenantId: "club", permissionKeys: ["events.manage"] };
beforeEach(() => {
  vi.clearAllMocks();
  f.events.mockResolvedValue([]);
  f.drafts.mockResolvedValue([]);
  f.menu.mockResolvedValue({});
  f.session.mockResolvedValue({ user: manager });
});
it.each([{ activeTenantId: "elsewhere" }, { id: "", effectiveUserId: "" }])(
  "does not fetch records or offer a fallback with a missing account or mismatched tenant %j",
  async patch => {
    f.session.mockResolvedValue({ user: { ...manager, ...patch } });
    await expect(VeranstaltungenPage({})).rejects.toThrow("not found");
    expect(f.events).not.toHaveBeenCalled();
    expect(f.drafts).not.toHaveBeenCalled();
    expect(f.menu).not.toHaveBeenCalled();
  },
);
it("loads one shared create menu for a manager", async () => {
  await VeranstaltungenPage({});
  expect(f.drafts).toHaveBeenCalledWith("club");
  expect(f.menu).toHaveBeenCalledOnce();
  expect(f.menu.mock.calls[0][0]).toMatchObject({
    userId: "reader", tenantId: "club",
    permissions: { training: false, match: true, tournament: true, veranstaltung: true },
  });
});
it("keeps the viewer directory free of manager drafts and actions", async () => {
  f.session.mockResolvedValue({ user: { ...manager, permissionKeys: ["events.view"] } });
  await VeranstaltungenPage({});
  expect(f.events).toHaveBeenCalledWith("club");
  expect(f.drafts).not.toHaveBeenCalled();
  expect(f.menu).not.toHaveBeenCalled();
});
