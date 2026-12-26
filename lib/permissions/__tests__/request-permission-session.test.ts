import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  getRequestAuthSession: vi.fn(),
  getRequestEffectivePermissions: vi.fn(),
}));

vi.mock("@/lib/auth/get-request-auth-session", () => ({
  getRequestAuthSession: mocks.getRequestAuthSession,
}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: mocks.getRequestEffectivePermissions,
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); },
}));

import { requirePermission } from "../require-permission";
import { requireAnyPermission } from "../require-any-permission";
import { resolveRequestAnyPermission } from "../resolve-request-any-permission";
import { hasPermission } from "../has-permission";

const active = "synthetic-active";
const alternate = "synthetic-alternate";
const read = PERMISSIONS.INFOBOARD_VIEW;
const manage = PERMISSIONS.INFOBOARD_MANAGE;

function session(activeTenantId: string | null = active) {
  return Object.freeze({
    user: Object.freeze({
      id: "synthetic-actor",
      effectiveUserId: "synthetic-viewer",
      activeTenantId,
      permissionKeys: Object.freeze([manage]),
    }),
  });
}

beforeEach(() => vi.resetAllMocks());

describe("fresh request-local page permission snapshots", () => {
  it.each([requirePermission.bind(null, read), requireAnyPermission.bind(null, [read])])(
    "refreshes controls from the live grant without mutating the cached session",
    async (gate) => {
      const raw = session();
      mocks.getRequestAuthSession.mockResolvedValue(raw);
      mocks.getRequestEffectivePermissions.mockResolvedValue({ platform: [], tenant: [read] });

      const result = await gate();
      expect(result).not.toBe(raw);
      expect(result.user).not.toBe(raw.user);
      expect(hasPermission(result, read)).toBe(true);
      expect(hasPermission(result, manage)).toBe(false);
      expect(raw.user.permissionKeys).toEqual([manage]);
      expect(mocks.getRequestEffectivePermissions).toHaveBeenCalledExactlyOnceWith("synthetic-viewer", active);
    },
  );

  it("returns fresh controls after a new grant and subsequent revocation", async () => {
    mocks.getRequestAuthSession.mockResolvedValue(session());
    mocks.getRequestEffectivePermissions
      .mockResolvedValueOnce({ platform: [], tenant: [read, manage] })
      .mockResolvedValueOnce({ platform: [], tenant: [read] });
    expect(hasPermission(await requirePermission(read), manage)).toBe(true);
    expect(hasPermission(await requirePermission(read), manage)).toBe(false);
  });

  it.each([requirePermission.bind(null, manage), requireAnyPermission.bind(null, [manage])])(
    "does not put permissions from explicit cross-tenant checks into the active session",
    async (gate) => {
      mocks.getRequestAuthSession.mockResolvedValue(session());
      mocks.getRequestEffectivePermissions.mockImplementation((_userId, tenantId) =>
        tenantId === alternate ? { platform: [], tenant: [manage] } : { platform: [], tenant: [read] });
      const result = await gate(alternate);
      expect(result.user.activeTenantId).toBe(active);
      expect(result.user.permissionKeys).toEqual([read]);
      expect(mocks.getRequestEffectivePermissions).toHaveBeenCalledWith("synthetic-viewer", alternate);
      expect(mocks.getRequestEffectivePermissions).toHaveBeenCalledWith("synthetic-viewer", active);
    },
  );

  it("does not inject tenant permissions in a platform session", async () => {
    mocks.getRequestAuthSession.mockResolvedValue(session(null));
    mocks.getRequestEffectivePermissions.mockImplementation((_userId, tenantId) =>
      tenantId === alternate ? { platform: [], tenant: [manage] } : { platform: [], tenant: [] });
    const result = await requirePermission(manage, alternate);
    expect(result.user.activeTenantId).toBeNull();
    expect(result.user.permissionKeys).toEqual([]);
  });

  it("returns a fresh denied snapshot for embeds, without a redirect", async () => {
    mocks.getRequestAuthSession.mockResolvedValue(session());
    mocks.getRequestEffectivePermissions.mockResolvedValue({ platform: [], tenant: [read] });
    const result = await resolveRequestAnyPermission([manage]);
    expect(result.kind).toBe("forbidden");
    if (result.kind === "forbidden") expect(result.session.user.permissionKeys).toEqual([read]);
  });

  it("does not change authoritative denial or issue a new session", async () => {
    mocks.getRequestAuthSession.mockResolvedValue(session());
    mocks.getRequestEffectivePermissions.mockResolvedValue({ platform: [], tenant: [] });
    await expect(requirePermission(manage)).rejects.toThrow("REDIRECT:/dashboard");
  });
});
