import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClubDashboardCommandCenter, { PreparedClubDashboardCommandCenter, prepareAuthorizedClubDashboardWorkspace, prepareClubDashboardWorkspace, settlePreparedClubDashboardWorkspace } from "../ClubDashboardCommandCenter";
import type { ClubDashboardSectionsBaseProps } from "../sections/ClubDashboardSectionContext";

const loaders = vi.hoisted(() => ({
  programme: vi.fn(), tasks: vi.fn(), attention: vi.fn(), quickAccess: vi.fn(),
}));
vi.mock("../sections/ClubDashboardProgrammeSectionAsync", () => ({ loadClubDashboardProgrammeSectionAsyncNode: loaders.programme }));
vi.mock("../sections/ClubDashboardTasksSectionAsync", () => ({ loadClubDashboardTasksSectionAsyncNode: loaders.tasks }));
vi.mock("../sections/ClubDashboardAttentionSectionAsync", () => ({ loadClubDashboardAttentionSectionAsyncNode: loaders.attention }));
vi.mock("../sections/ClubDashboardQuickAccessSectionAsync", () => ({ loadClubDashboardQuickAccessSectionAsyncNode: loaders.quickAccess }));
vi.mock("@/lib/dashboard/preview-startup", () => ({ dashboardPhase: () => undefined }));
vi.mock("@/lib/incident/sce-hotfix-login-01-trace", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/incident/sce-hotfix-login-01-trace")>(),
  finishSceHotfixLogin01DashboardTrace: vi.fn(),
}));
vi.mock("../SceHotfixLogin01DashboardClientMarks", () => ({ SceHotfixLogin01DashboardClientMarks: () => null }));
vi.mock("../PersonalDashboardSectionPendingFallback", () => ({ PersonalDashboardSectionPendingFallback: () => <p data-testid="pending-workspace">Wird geladen</p> }));

const all = Object.values(loaders);
const context: ClubDashboardSectionsBaseProps = {
  tenantId: "isolated-club",
  userId: "isolated-user",
  tenantClubName: "Verification Club",
  actor: { tenantId: "isolated-club", userId: "isolated-user", permissionKeys: [] },
  permissionKeys: [],
  fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" },
};
function deferred() {
  let resolve!: (value: null) => void;
  const promise = new Promise<null>(done => { resolve = done; });
  return { promise, resolve };
}

describe("Dashboard workspace request preparation", () => {
  beforeEach(() => { for (const load of all) load.mockReset().mockResolvedValue(null); });

  it("starts all four existing authorized loads immediately with the same per-request context", async () => {
    const gates = all.map(() => deferred());
    for (let index = 0; index < all.length; index++) all[index].mockReturnValueOnce(gates[index].promise);
    const prepared = prepareClubDashboardWorkspace(context);
    expect(prepared.getReady()).toBeUndefined();
    const scope = loaders.programme.mock.calls[0][0].sectionContext;
    expect(scope).toMatchObject({ tenantId: context.tenantId, userId: context.userId, actor: context.actor });
    for (const load of all) {
      expect(load).toHaveBeenCalledOnce();
      expect(load.mock.calls[0][0].sectionContext).toBe(scope);
    }
    gates.forEach(gate => gate.resolve(null));
    expect((await prepared.settled).kind).toBe("ready");
    expect(prepared.getReady()).toBeDefined();
  });

  it("can send a pending workspace before actor resolution without reading private sections", async () => {
    let authorize!: (actor: NonNullable<ClubDashboardSectionsBaseProps["actor"]>) => void;
    const actor = new Promise<NonNullable<ClubDashboardSectionsBaseProps["actor"]>>(resolve => { authorize = resolve; });
    const { actor: expectedActor, permissionKeys, ...input } = context;
    const preparedWorkspace = prepareAuthorizedClubDashboardWorkspace(input, actor);
    expect(renderToStaticMarkup(<PreparedClubDashboardCommandCenter preparedWorkspace={preparedWorkspace} />))
      .toContain('data-testid="pending-workspace"');
    for (const load of all) expect(load).not.toHaveBeenCalled();
    authorize(expectedActor!);
    expect((await preparedWorkspace.settled).kind).toBe("ready");
    for (const load of all) {
      expect(load).toHaveBeenCalledOnce();
      expect(load.mock.calls[0][0].sectionContext).toMatchObject({
        tenantId: context.tenantId, userId: context.userId, actor: expectedActor, permissionKeys,
      });
    }
    const html = renderToStaticMarkup(<PreparedClubDashboardCommandCenter preparedWorkspace={preparedWorkspace} />);
    expect(html).toContain('data-testid="personal-dashboard-workspace"');
    expect(html).not.toContain('data-testid="pending-workspace"');
    for (const load of all) expect(load).toHaveBeenCalledOnce();
  });

  it("uses the resolved workspace directly without invoking any loader again", async () => {
    loaders.programme.mockResolvedValue(<p data-testid="prepared-programme">Mein Tag</p>);
    loaders.tasks.mockResolvedValue(<p data-testid="prepared-tasks">Meine Aufgaben</p>);
    loaders.attention.mockResolvedValue(<p data-testid="prepared-attention">Prioritäten</p>);
    loaders.quickAccess.mockResolvedValue(<p data-testid="prepared-quick-access">Schnellzugriff</p>);
    const preparedWorkspace = prepareClubDashboardWorkspace(context);
    await preparedWorkspace.settled;
    const html = renderToStaticMarkup(<ClubDashboardCommandCenter {...context} preparedWorkspace={preparedWorkspace} />);
    expect(html).toContain('data-testid="personal-dashboard-workspace"');
    expect(html).not.toContain('data-testid="pending-workspace"');
    const ordered = ["prepared-programme", "prepared-tasks", "prepared-attention", "prepared-quick-access"];
    for (const id of ordered) expect(html).toContain('data-testid="' + id + '"');
    expect(ordered.map(id => html.indexOf(id))).toEqual(ordered.map(id => html.indexOf(id)).sort((a, b) => a - b));
    for (const load of all) expect(load).toHaveBeenCalledOnce();
  });

  it("preserves the accessible fallback while data is pending and keeps errors attached", async () => {
    const gate = deferred();
    const failure = new Error("synthetic read failure");
    loaders.tasks.mockReturnValueOnce(gate.promise);
    loaders.attention.mockRejectedValueOnce(failure);
    const preparedWorkspace = prepareClubDashboardWorkspace(context);
    const html = renderToStaticMarkup(<ClubDashboardCommandCenter {...context} preparedWorkspace={preparedWorkspace} />);
    expect(html).toContain('data-testid="pending-workspace"');
    expect(html).not.toContain('data-testid="personal-dashboard-workspace"');
    expect(await preparedWorkspace.settled).toEqual({ kind: "failed", error: failure });
    expect(preparedWorkspace.getReady()).toBeUndefined();
    gate.resolve(null);
  });

  it("includes a quickly resolved workspace in initial markup using only the shared deadline", async () => {
    const preparedWorkspace = prepareClubDashboardWorkspace(context);
    await settlePreparedClubDashboardWorkspace(preparedWorkspace, performance.now() + 100);
    expect(preparedWorkspace.getReady()).toBeDefined();
    const html = renderToStaticMarkup(<PreparedClubDashboardCommandCenter preparedWorkspace={preparedWorkspace} />);
    expect(html).toContain('data-testid="personal-dashboard-workspace"');
    expect(html).not.toContain('data-testid="pending-workspace"');
    for (const load of all) expect(load).toHaveBeenCalledOnce();
  });

  it("does not create a new wait window after deadline and leaves slow work intact", async () => {
    const gate = deferred();
    loaders.tasks.mockReturnValueOnce(gate.promise);
    const preparedWorkspace = prepareClubDashboardWorkspace(context);
    await settlePreparedClubDashboardWorkspace(preparedWorkspace, performance.now() - 1);
    expect(preparedWorkspace.getReady()).toBeUndefined();
    expect(renderToStaticMarkup(<PreparedClubDashboardCommandCenter preparedWorkspace={preparedWorkspace} />))
      .toContain('data-testid="pending-workspace"');
    gate.resolve(null);
    expect((await preparedWorkspace.settled).kind).toBe("ready");
    for (const load of all) expect(load).toHaveBeenCalledOnce();
  });

  it("does not share prepared data or request context across actors or tenants", async () => {
    const second: ClubDashboardSectionsBaseProps = {
      ...context, tenantId: "other-isolated-club", userId: "other-isolated-user",
      actor: { tenantId: "other-isolated-club", userId: "other-isolated-user", permissionKeys: [] },
    };
    const first = prepareClubDashboardWorkspace(context);
    const other = prepareClubDashboardWorkspace(second);
    await Promise.all([first.settled, other.settled]);
    for (const load of all) {
      expect(load).toHaveBeenCalledTimes(2);
      const [firstCall, otherCall] = load.mock.calls.map(call => call[0].sectionContext);
      expect(firstCall).not.toBe(otherCall);
      expect(firstCall.tenantId).toBe(context.tenantId);
      expect(otherCall.tenantId).toBe(second.tenantId);
      expect(otherCall.userId).toBe(second.userId);
    }
    expect(first.getReady()).not.toBe(other.getReady());
  });
});
