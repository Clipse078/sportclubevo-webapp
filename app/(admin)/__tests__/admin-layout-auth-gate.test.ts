/**
 * SCE-AUTH-LOGOUT-03 — admin shell rejects unauthenticated users.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { preview, getAll } = vi.hoisted(() => ({ preview: vi.fn(() => false), getAll: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll }) }));
vi.mock("@/lib/db/preview-capacity", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/db/preview-capacity")>(),
  capacityPreview: preview,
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
});
