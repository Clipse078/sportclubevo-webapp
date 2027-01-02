import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "next-auth";
import { renderToStaticMarkup } from "react-dom/server";
import { loadClubDashboardViewNode } from "../ClubDashboardView";

const m = vi.hoisted(() => ({
  tenant: vi.fn(), context: vi.fn(), auth: vi.fn(), actor: vi.fn(),
  profile: vi.fn(), workspace: vi.fn(), settle: vi.fn(),
}));
vi.mock("@/lib/dashboard/preview-startup", () => ({ dashboardStartup: () => undefined }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: m.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: m.tenant }));
vi.mock("@/lib/dashboard/personal-context", () => ({ resolvePersonalContext: m.context }));
vi.mock("@/lib/dashboard/render-actor", () => ({ getDashboardActor: m.actor }));
vi.mock("@/lib/server/request-cache", () => ({ getPersonProfileByUserIdCached: m.profile }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => () => "Club dashboard" }));
vi.mock("@/components/ui/dashboard/PersonalDashboardCockpitGreeting", () => ({
  PersonalDashboardCockpitGreeting: () => <div data-testid="greeting" />,
}));
vi.mock("../ClubDashboardCommandCenter", () => ({
  prepareAuthorizedClubDashboardWorkspace: m.workspace,
  settlePreparedClubDashboardWorkspace: m.settle,
  PreparedClubDashboardCommandCenter: () => <div data-testid="workspace" />,
}));

function session(overrides: Partial<Session["user"]> = {}): Session {
  return { expires: "2027-02-01", user: {
    id: "fixture-user", email: "fixture@example.invalid", firstName: "Fixture", lastName: "User",
    roleKeys: [], permissionKeys: [], activeTenantId: "fixture-club",
    activeMembershipId: "fixture-membership", availableTenants: [], isImpersonating: false,
    ...overrides,
  } };
}
const tenant = { id: "fixture-club", name: "Fixture club", locale: "de-CH", timezone: "Europe/Zurich" };

describe("Dashboard live authorization before relationship reads", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.tenant.mockResolvedValue(tenant);
    m.auth.mockResolvedValue(null);
    m.context.mockResolvedValue(null);
    m.actor.mockImplementation(async (userId, tenantId) => ({ userId, tenantId, permissionKeys: [] }));
    m.profile.mockResolvedValue(null);
    m.workspace.mockReturnValue({});
    m.settle.mockResolvedValue(undefined);
  });

  it("waits for the live tenant before any relationship or workspace read", async () => {
    let release!: (value: typeof tenant) => void;
    m.tenant.mockReturnValue(new Promise(resolve => { release = resolve; }));
    const pending = loadClubDashboardViewNode({ authenticatedSession: session() });
    expect(m.context).not.toHaveBeenCalled();
    expect(m.workspace).not.toHaveBeenCalled();
    expect(m.actor).not.toHaveBeenCalled();
    expect(m.profile).not.toHaveBeenCalled();
    release(tenant);
    const html = renderToStaticMarkup(await pending);
    expect(html).toContain('data-testid="workspace"');
    expect(m.actor).toHaveBeenCalledExactlyOnceWith("fixture-user", tenant.id);
    expect(m.auth).not.toHaveBeenCalled();
  });

  it.each([
    { activeMembershipId: null },
    { activeTenantId: null },
    { id: "" },
    { isImpersonating: true },
    { actorUserId: "other-user" },
    { effectiveUserId: "other-user" },
  ] satisfies Partial<Session["user"]>[])("never prefetches an incomplete or substituted scope (%j)", async overrides => {
    await loadClubDashboardViewNode({ authenticatedSession: session(overrides) });
    expect(m.context).not.toHaveBeenCalled();
  });

  it("does not start any protected workspace or prefetch for an explicit null session", async () => {
    const html = renderToStaticMarkup(await loadClubDashboardViewNode({ authenticatedSession: null }));
    expect(m.context).not.toHaveBeenCalled();
    expect(m.workspace).not.toHaveBeenCalled();
    expect(m.actor).not.toHaveBeenCalled();
    expect(m.auth).not.toHaveBeenCalled();
    expect(html).not.toContain('data-testid="workspace"');
  });

  it("keeps two simultaneous tenant scopes independent", async () => {
    m.tenant.mockResolvedValueOnce(tenant).mockResolvedValueOnce({ ...tenant, id: "other-club" });
    await Promise.all([
      loadClubDashboardViewNode({ authenticatedSession: session() }),
      loadClubDashboardViewNode({ authenticatedSession: session({
        id: "other-user", activeTenantId: "other-club", activeMembershipId: "other-membership",
      }) }),
    ]);
    expect(m.context).not.toHaveBeenCalled();
    expect(m.workspace).toHaveBeenCalledWith(expect.objectContaining({ tenantId: tenant.id, userId: "fixture-user" }), expect.any(Promise));
    expect(m.workspace).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "other-club", userId: "other-user" }), expect.any(Promise));
    expect(m.actor).toHaveBeenCalledWith("fixture-user", tenant.id);
    expect(m.actor).toHaveBeenCalledWith("other-user", "other-club");
  });

  it("a missing live tenant does not invoke the actor or workspace", async () => {
    m.tenant.mockResolvedValueOnce(null);
    const html = renderToStaticMarkup(await loadClubDashboardViewNode({ authenticatedSession: session() }));
    expect(html).toContain('data-testid="greeting"');
    expect(html).not.toContain('data-testid="workspace"');
    expect(m.context).not.toHaveBeenCalled();
    expect(m.actor).not.toHaveBeenCalled();
    expect(m.workspace).not.toHaveBeenCalled();
  });
});
