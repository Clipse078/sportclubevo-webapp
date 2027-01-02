/**
 * SCE-AUTH-LOGOUT-03 — admin shell rejects unauthenticated users.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { isValidElement, type ReactNode } from "react";

const { preview, getAll } = vi.hoisted(() => ({ preview: vi.fn(() => false), getAll: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll }) }));
vi.mock("@/lib/db/preview-capacity", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/db/preview-capacity")>(),
  isolatedPreview: preview,
}));

// Exercise real session resolution without starting a database in the layout tests.
vi.mock("@/lib/db/prisma", () => ({
  prisma: {},
  startPreviewPool: vi.fn(),
  preparePreviewEngine: vi.fn(),
}));

const mockAuth = vi.fn();
const mockRedirect = vi.fn((url: string): never => {
  throw new Error(`REDIRECT:${url}`);
});

vi.mock("@/auth", () => ({ auth: mockAuth }));
vi.mock("next/navigation", () => ({ redirect: mockRedirect }));
vi.mock("@/lib/tenants/active-tenant", () => ({
  getActiveTenant: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/server/request-cache", () => ({ getPersonProfileByUserIdCached: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/nav/resolve-shell-navigation-permission-keys", () => ({ resolveShellNavigationPermissionKeys: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/personal-actions/access", () => ({ resolvePersonalParticipationNavCapability: vi.fn().mockResolvedValue(false) }));
vi.mock("@/lib/permissions/vereinsleitung-workspace-access", () => ({ userHasVereinsleitungNavigationAccess: vi.fn().mockResolvedValue(false) }));
vi.mock("@/lib/people/queries", () => ({
  getPersonProfileByUserId: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/components/admin/layout/AdminSidebar", () => ({
  default: () => null,
}));
vi.mock("@/components/admin/layout/AppTopNav", () => ({
  default: () => null,
}));
vi.mock("@/components/admin/deployment/StageEnvironmentBanner", () => ({
  default: () => null,
}));

describe("admin layout auth gate", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  beforeEach(() => {
    vi.stubEnv("SCE_STREAM_SHELL_TRIAL", "1");
    preview.mockReturnValue(false);
    getAll.mockReset();
    vi.resetModules();
    mockRedirect.mockImplementation((url: string): never => {
      throw new Error(`REDIRECT:${url}`);
    });
  });

  it("redirects unauthenticated users to /login", async () => {
    mockAuth.mockResolvedValue(null);

    const { default: AdminLayout } = await import("../layout");

    await expect(AdminLayout({ children: null })).rejects.toThrow("REDIRECT:/login");
  });

  it("keeps anonymous Preview requests outside the streaming boundary", async () => {
    preview.mockReturnValue(true);
    getAll.mockReturnValue([]);
    mockAuth.mockResolvedValue(null);
    const { default: AdminLayout } = await import("../layout");
    await expect(AdminLayout({ children: null })).rejects.toThrow("REDIRECT:/login");
  });

  it("keeps the normal redirect for Preview when the experiment is off", async () => {
    vi.stubEnv("SCE_STREAM_SHELL_TRIAL", "0");
    preview.mockReturnValue(true);
    getAll.mockReturnValue([{ name: "authjs.session-token" }]);
    mockAuth.mockResolvedValue(null);
    const { default: AdminLayout } = await import("../layout");
    await expect(AdminLayout({ children: null })).rejects.toThrow("REDIRECT:/login");
    expect(getAll).not.toHaveBeenCalled();
  });

  it("a stale session hint only streams the neutral fallback", async () => {
    preview.mockReturnValue(true);
    getAll.mockReturnValue([{ name: "__Secure-authjs.session-token.0" }]);
    mockAuth.mockResolvedValue(null);
    const { default: AdminLayout } = await import("../layout");
    const shell = await AdminLayout({ children: "private marker" });
    expect(JSON.stringify(shell.props.fallback)).not.toContain("private marker");
    const gate = shell.props.children;
    await expect(gate.type(gate.props)).rejects.toThrow("REDIRECT:/login");
  });
  it("joins the exact permission projection before emitting the authenticated shell", async () => {
    mockAuth.mockResolvedValue({user:{id:"fixture",activeTenantId:"club-a",email:"fixture@example.invalid"}});
    const { resolveShellNavigationPermissionKeys } = await import("@/lib/nav/resolve-shell-navigation-permission-keys");
    let release!: (value: Awaited<ReturnType<typeof resolveShellNavigationPermissionKeys>>) => void;
    const pending = new Promise<Awaited<ReturnType<typeof resolveShellNavigationPermissionKeys>>>(resolve => { release=resolve; });
    vi.mocked(resolveShellNavigationPermissionKeys).mockReturnValueOnce(pending);
    const { default: AdminLayout } = await import("../layout");
    let emitted=false;
    const result=AdminLayout({children:"private marker"}).then(shell=>{emitted=true;return shell;});
    await vi.waitFor(()=>expect(resolveShellNavigationPermissionKeys).toHaveBeenCalledWith({effectiveUserId:"fixture",activeTenantId:"club-a"}));
    expect(emitted).toBe(false);
    release([]);
    await expect(result).resolves.toBeTruthy();
    expect(emitted).toBe(true);
  });

  it("fails closed when the navigation permission projection rejects", async () => {
    mockAuth.mockResolvedValue({user:{id:"fixture",activeTenantId:"club-a",email:"fixture@example.invalid"}});
    const { resolveShellNavigationPermissionKeys } = await import("@/lib/nav/resolve-shell-navigation-permission-keys");
    vi.mocked(resolveShellNavigationPermissionKeys).mockRejectedValueOnce(new Error("fixture permission unavailable"));
    const { default: AdminLayout } = await import("../layout");
    await expect(AdminLayout({children:"private marker"})).rejects.toThrow("fixture permission unavailable");
  });

  it("isolates persistent navigation state by effective user and exact club membership", async () => {
    const { default: AdminLayout } = await import("../layout");
    function navKey(node: ReactNode): string | null {
      if (Array.isArray(node)) {
        for (const child of node) {
          const key = navKey(child);
          if (key !== null) return key;
        }
      }
      if (isValidElement<{ children?: ReactNode }>(node)) {
        if (typeof node.type === "function" && node.type.name === "ResolvedNavigation") return node.key;
        return navKey(node.props.children);
      }
      return null;
    }
    const keyFor = async (id: string, activeTenantId: string, activeMembershipId: string) => {
      mockAuth.mockResolvedValue({user:{id,activeTenantId,activeMembershipId,email:"synthetic@example.invalid"}});
      return navKey(await AdminLayout({children:null}));
    };
    const first = await keyFor("u-1","club-a","m-1");
    expect(first).not.toBeNull();
    expect(await keyFor("u-1","club-a","m-1")).toBe(first);
    expect(await keyFor("u-1","club-b","m-2")).not.toBe(first);
    expect(await keyFor("u-2","club-a","m-3")).not.toBe(first);
    expect(await keyFor("u-1","club-a","m-4")).not.toBe(first);
  });

  it("projects the separate platform-only client boundary without changing club navigation", async () => {
    const { default: AdminLayout } = await import("../layout");
    function findNavigation(node: ReactNode): React.ReactElement | null {
      if (Array.isArray(node)) {
        for (const child of node) {
          const match = findNavigation(child);
          if (match) return match;
        }
      }
      if (isValidElement<{children?:ReactNode}>(node)) {
        if (typeof node.type === "function" && node.type.name === "ResolvedNavigation") return node;
        return findNavigation(node.props.children);
      }
      return null;
    }
    for(const [activeTenantId,roleKeys,expected] of [
      [null,["super_admin"],"PlatformAppShellNavigation"],
      ["club-a",["super_admin"],"AdaptiveClubNavigation"],
      ["club-a",[],"AdaptiveClubNavigation"],
    ] as const){
      mockAuth.mockResolvedValue({user:{id:"synthetic-user",activeTenantId,roleKeys,email:"synthetic@example.invalid"}});
      const navigation=findNavigation(await AdminLayout({children:null}));
      expect(navigation).not.toBeNull();
      const resolve=navigation!.type as (props:unknown)=>Promise<React.ReactElement>;
      const rendered=await resolve(navigation!.props);
      expect((rendered.type as {name?:string}).name).toBe(expected);
    }
  });

});
