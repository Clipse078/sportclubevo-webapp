import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadClubDashboardQuickAccessSectionAsyncNode } from "../sections/ClubDashboardQuickAccessSectionAsync";
import type { ClubDashboardSectionsBaseProps } from "../sections/ClubDashboardSectionContext";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const ports = vi.hoisted(() => ({
  pins: vi.fn(), secondary: vi.fn(), builder: vi.fn(), crest: vi.fn(),
}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/dashboard/quick-access/resolve-quick-access", () => ({ resolvePersonalQuickAccess: ports.pins }));
vi.mock("@/lib/dashboard/personal-dashboard-section-status", () => ({ loadPersonalDashboardSecondarySectionOutcome: ports.secondary }));
vi.mock("@/lib/sce/activity-create/build-activity-create-menu-props.server", () => ({ buildSceActivityCreateMenuProps: ports.builder }));
vi.mock("@/lib/server/request-cache", () => ({ getTenantClubCrestUrlCached: ports.crest }));
vi.mock("@/components/sce/activity-create/SceActivityCreateMenu", () => ({ default: () => <p data-testid="create-menu" /> }));
vi.mock("@/components/ui/dashboard", () => ({
  PersonalQuickAccess: ({ createMenu }: { createMenu: React.ReactNode }) => <section data-testid="shortcut-content">{createMenu}</section>,
  PersonalDashboardSecondary: () => <section data-testid="secondary-content" />,
}));
vi.mock("../PersonalDashboardSectionPendingFallback", () => ({
  PersonalDashboardSectionPendingFallback: ({ mode }: { mode: string }) => <p role="status" data-testid={mode}>Pending</p>,
}));
vi.mock("../PersonalDashboardSectionRetry", () => ({
  PersonalDashboardSectionRetry: ({ testId }: { testId: string }) => <p role="status" data-testid={testId}>Failed</p>,
}));
const props: ClubDashboardSectionsBaseProps = {
  tenantId: "fixture-tenant", userId: "fixture-actor", tenantClubName: "Fixture club",
  actor: { tenantId: "fixture-tenant", userId: "fixture-actor", permissionKeys: [] },
  permissionKeys: [], fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" },
};
const emptyPins = { items: [], activeKeys: [], catalog: [] };
function stream(node: React.ReactNode) {
  const out = new PassThrough();
  let html = "";
  out.on("data", chunk => { html += chunk.toString(); });
  const end = new Promise<string>((resolve, reject) => { out.on("end", () => resolve(html)); out.on("error", reject); });
  // Shell emission includes primary markup while awaiting the secondary reader.
  let signal!: () => void;
  const shell = new Promise<void>(resolve => { signal = resolve; });
  const errors: unknown[] = [];
  const render = renderToPipeableStream(<main><section data-testid="primary-grid">Today</section>{node}</main>, {
    onShellReady() { render.pipe(out); signal(); },
    onShellError(error) { out.destroy(error instanceof Error ? error : new Error(String(error))); signal(); },
    onError(error) { errors.push(error); },
  });
  return { shell, end, html: () => html, errors, abort: () => render.abort() };
}

describe("Actual dashboard secondary streaming boundary", () => {
  beforeEach(() => {
    ports.pins.mockReset().mockResolvedValue(emptyPins);
    ports.secondary.mockReset().mockResolvedValue({ kind: "success", data: { newsItems: [], activitySources: [] } });
    ports.builder.mockReset().mockResolvedValue({});
    ports.crest.mockReset().mockResolvedValue(null);
  });
  it("leaves all authorized reads unstarted until rendering, and sends actual primary markup during a slow scoped secondary read", async () => {
    let release!: (value: typeof emptyPins) => void;
    ports.pins.mockReturnValueOnce(new Promise<typeof emptyPins>(resolve => { release = resolve; }));
    const slot = await loadClubDashboardQuickAccessSectionAsyncNode(props);
    expect(ports.pins).not.toHaveBeenCalled();
    expect(ports.secondary).not.toHaveBeenCalled();
    const result = stream(slot);
    try {
      await result.shell;
      expect(result.html()).toContain('data-testid="primary-grid"');
      expect(result.html()).toContain('data-testid="quick-access"');
      expect(result.html()).not.toContain('data-testid="shortcut-content"');
      expect(ports.pins).toHaveBeenCalledExactlyOnceWith({ tenantId: props.tenantId, userId: props.userId, permissionKeys: [], locale: "de-CH" });
      expect(ports.secondary).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ tenantId: props.tenantId, userId: props.userId, actor: props.actor, permissionKeys: [] }));
      expect(ports.builder).not.toHaveBeenCalled();
      expect(ports.crest).not.toHaveBeenCalled();
      release(emptyPins);
      expect(await result.end).toContain('data-testid="shortcut-content"');
      expect(result.errors).toEqual([]);
      expect(ports.pins).toHaveBeenCalledTimes(1);
    } finally { result.abort(); }
  });
  it("preserves the independent secondary failure indicator without removing the primary grid or scoped shortcuts", async () => {
    ports.secondary.mockResolvedValueOnce({ kind: "failed" });
    const result = stream(await loadClubDashboardQuickAccessSectionAsyncNode(props));
    const html = await result.end;
    for (const id of ["primary-grid", "shortcut-content", "personal-dashboard-secondary-error"]) expect(html).toContain('data-testid="' + id + '"');
    expect(html).not.toContain('data-testid="secondary-content"');
    expect(result.errors).toEqual([]);
    expect(ports.builder).not.toHaveBeenCalled();
  });
  it("only builds the canonical create menu for the same permitted actor and tenant", async () => {
    const permissionKeys = [PERMISSIONS.TRAININGS_MANAGE];
    const permitted = { ...props, permissionKeys, actor: { ...props.actor!, permissionKeys } };
    const result = stream(await loadClubDashboardQuickAccessSectionAsyncNode(permitted));
    const html = await result.end;
    expect(html).toContain('data-testid="create-menu"');
    expect(ports.crest).toHaveBeenCalledExactlyOnceWith(props.tenantId);
    expect(ports.builder).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      tenantId: props.tenantId, userId: props.userId, tenantClubName: props.tenantClubName,
    }));
    expect(result.errors).toEqual([]);
  });
});
