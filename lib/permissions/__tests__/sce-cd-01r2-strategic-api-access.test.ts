import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  requireApiTenantPermissionContext: vi.fn(),
  userHasVereinsleitungWorkspaceAccess: vi.fn(),
  isUsablePlatformSuperAdmin: vi.fn(),
  getActorContext: vi.fn(),
  getEffectivePermissions: vi.fn(),
  userRoleFindMany: vi.fn(),
  membershipFindFirst: vi.fn(),
  tenantFindUnique: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mocks.auth,
}));

vi.mock("@/lib/permissions/require-api-tenant-context", () => ({
  requireApiTenantPermissionContext: mocks.requireApiTenantPermissionContext,
}));

vi.mock("@/lib/permissions/vereinsleitung-workspace-access", () => ({
  userHasVereinsleitungWorkspaceAccess: mocks.userHasVereinsleitungWorkspaceAccess,
}));

vi.mock("@/lib/security/platform-superadmin", () => ({
  isUsablePlatformSuperAdmin: mocks.isUsablePlatformSuperAdmin,
}));

vi.mock("@/lib/visibility/get-actor-context", () => ({
  getActorContext: mocks.getActorContext,
}));

vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({
    getEffectivePermissions: mocks.getEffectivePermissions,
  }),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    userRole: { findMany: mocks.userRoleFindMany },
    tenantMembership: { findFirst: mocks.membershipFindFirst },
    tenant: { findUnique: mocks.tenantFindUnique },
  },
}));

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext, resolveLiveTenantActor } from "@/lib/permissions/require-strategic-api-context";

describe("requireStrategicApiContext (SCE-CD-01R2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({
      user: {
        id: "user-1",
        effectiveUserId: "user-1",
        activeTenantId: "tenant-1",
      },
    });
    mocks.userHasVereinsleitungWorkspaceAccess.mockResolvedValue(true);
    mocks.isUsablePlatformSuperAdmin.mockResolvedValue(false);
    mocks.requireApiTenantPermissionContext.mockResolvedValue({
      ok: true,
      context: {
        tenantId: "tenant-1",
        actorUserId: "user-1",
        roleKeys: ["board"],
        permissionKeys: [PERMISSIONS.TARGETS_VIEW],
      },
    });
    mocks.getActorContext.mockResolvedValue({ userId: "user-1", tenantId: "tenant-1", roleKeys: ["board"], permissionKeys: [PERMISSIONS.TARGETS_VIEW] });
    mocks.getEffectivePermissions.mockResolvedValue({ platform: [], tenant: [PERMISSIONS.TARGETS_VIEW] });
    mocks.userRoleFindMany.mockResolvedValue([{ role: { key: "board" } }]);
    mocks.membershipFindFirst.mockResolvedValue({ id: "synthetic-membership" });
    mocks.tenantFindUnique.mockResolvedValue({ id: "tenant-1" });
  });

  it("uses one matching live actor and denies revocation or mismatched identity", async () => {
    const role = { userId: "user-1", tenantId: "tenant-1", roleKeys: ["board"], permissionKeys: [PERMISSIONS.MEETINGS_VIEW] };
    const read = () => requireStrategicApiContext([PERMISSIONS.MEETINGS_VIEW], "live-meeting-list");
    mocks.getActorContext.mockResolvedValueOnce(role);
    const allowed = await read();
    expect(allowed.ok && allowed.context.actor).toBe(role);
    expect(mocks.getActorContext).toHaveBeenCalledWith(
      { id: "user-1", roleKeys: [], permissionKeys: [] }, "tenant-1",
    );
    for (const actor of [{ ...role, permissionKeys: [] }, { ...role, userId: "other" }, { ...role, tenantId: "other" }]) {
      mocks.getActorContext.mockResolvedValueOnce(actor);
      const denied = await read();
      expect(!denied.ok && denied.response.status).toBe(403);
    }
    expect(mocks.requireApiTenantPermissionContext).not.toHaveBeenCalled();
    expect(mocks.auth).toHaveBeenCalledTimes(4);
  });

  it("returns 403 when VL workspace policy denies", async () => {
    mocks.userHasVereinsleitungWorkspaceAccess.mockResolvedValue(false);
    const result = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("preserves the platform path for a usable superadmin with a matching effective grant", async () => {
    mocks.isUsablePlatformSuperAdmin.mockResolvedValue(true);
    const result = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
    expect(result.ok).toBe(true);
    expect(mocks.requireApiTenantPermissionContext).not.toHaveBeenCalled();
  });

  it("never restores a revoked manage right or role from a hydrated cached actor", async () => {
    mocks.getActorContext.mockResolvedValue({
      userId: "user-1", tenantId: "tenant-1", roleKeys: ["board", "revoked"],
      permissionKeys: [PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE],
    });
    const result = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
    expect(result.ok && result.context.actor.permissionKeys).toEqual([PERMISSIONS.TARGETS_VIEW]);
    expect(result.ok && result.context.actor.roleKeys).toEqual(["board"]);
    const actor = await resolveLiveTenantActor("tenant-1", "user-1");
    expect(actor?.permissionKeys).toEqual([PERMISSIONS.TARGETS_VIEW]);
    expect(actor?.roleKeys).toEqual(["board"]);
  });

  it("denies superadmin when the requested feature right was revoked even if hydration still carries it", async () => {
    mocks.isUsablePlatformSuperAdmin.mockResolvedValue(true);
    mocks.getEffectivePermissions.mockResolvedValue({ platform: [], tenant: [] });
    const denied = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
    expect(!denied.ok && denied.response.status).toBe(403);
  });

  it("denies mismatched platform visibility actor, mid-request platform revocation and inactive tenant", async () => {
    mocks.isUsablePlatformSuperAdmin.mockResolvedValue(true);
    mocks.getActorContext.mockResolvedValueOnce({
      userId: "user-1", tenantId: "other", roleKeys: ["board"], permissionKeys: [PERMISSIONS.TARGETS_VIEW],
    });
    let result = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
    expect(!result.ok && result.response.status).toBe(403);
    mocks.isUsablePlatformSuperAdmin.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    result = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
    expect(!result.ok && result.response.status).toBe(403);
    mocks.tenantFindUnique.mockResolvedValueOnce(null);
    result = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
    expect(!result.ok && result.response.status).toBe(403);
  });

  it("requires active membership or a usable platform administrator for live actor resolution", async () => {
    mocks.membershipFindFirst.mockResolvedValue(null);
    expect(await resolveLiveTenantActor("tenant-1", "user-1")).toBeNull();
    mocks.isUsablePlatformSuperAdmin.mockResolvedValue(true);
    mocks.tenantFindUnique.mockResolvedValue(null);
    expect(await resolveLiveTenantActor("tenant-1", "user-1")).toBeNull();
    expect(mocks.getActorContext).not.toHaveBeenCalled();
  });

  it("uses tenant permission context for club admins and VL members", async () => {
    const result = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
    expect(result.ok).toBe(true);
    expect(mocks.requireApiTenantPermissionContext).toHaveBeenCalled();
  });
  it("rejects revoked or mismatched access after the initial gate succeeds", async () => {
    const valid = { userId: "user-1", tenantId: "tenant-1", roleKeys: ["board"], permissionKeys: [PERMISSIONS.TARGETS_VIEW] };
    for (const actor of [{ ...valid, permissionKeys: [] }, { ...valid, tenantId: "other" }, { ...valid, userId: "other" }]) {
      mocks.getActorContext.mockResolvedValueOnce(actor);
      const result = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
      expect(!result.ok && result.response.status).toBe(403);
    }
    mocks.requireApiTenantPermissionContext.mockResolvedValueOnce({
      ok: true,
      context: { tenantId: "other", actorUserId: "user-1", roleKeys: [], permissionKeys: [PERMISSIONS.TARGETS_VIEW] },
    });
    const result = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW]);
    expect(!result.ok && result.response.status).toBe(403);
    expect(mocks.getActorContext).toHaveBeenCalledTimes(3);
  });

});
