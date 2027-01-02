import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDashboardActor } from "../render-actor";

const reads = vi.hoisted(() => ({
  capacity: vi.fn(), membership: vi.fn(), snapshot: vi.fn(), permissions: vi.fn(),
  db: {},
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: reads.db }));
vi.mock("@/lib/db/preview-capacity", () => ({ capacityPreview: reads.capacity }));
vi.mock("@/lib/permissions/active-render-membership", () => ({ getActiveRenderMembership: reads.membership }));
vi.mock("@/lib/permissions/services/render-permission-snapshot", () => ({ getRenderPermissionSnapshot: reads.snapshot }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({ getRequestEffectivePermissions: reads.permissions }));

describe("exact request dashboard render actor", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    reads.capacity.mockReturnValue(false);
    reads.snapshot.mockResolvedValue({ membershipId: "membership-a" });
    reads.membership.mockResolvedValue({ id: "membership-a" });
    reads.permissions.mockResolvedValue({ platform: ["platform.read"], tenant: ["tasks.view"] });
  });
  it("uses the shared live render snapshot, not a redundant membership read", async () => {
    expect(await getDashboardActor("user-a", "tenant-a")).toEqual({
      userId: "user-a", tenantId: "tenant-a", permissionKeys: ["platform.read", "tasks.view"],
    });
    expect(reads.snapshot).toHaveBeenCalledExactlyOnceWith(reads.db, "user-a", "tenant-a");
    expect(reads.permissions).toHaveBeenCalledExactlyOnceWith("user-a", "tenant-a");
    expect(reads.membership).not.toHaveBeenCalled();
  });
  it("denies missing membership and an empty scope before reading permissions", async () => {
    reads.snapshot.mockResolvedValue({ membershipId: null });
    expect((await getDashboardActor("user-a", "tenant-b")).permissionKeys).toEqual([]);
    expect((await getDashboardActor("", "tenant-a")).permissionKeys).toEqual([]);
    expect(reads.snapshot).toHaveBeenCalledExactlyOnceWith(reads.db, "user-a", "tenant-b");
    expect(reads.permissions).not.toHaveBeenCalled();
  });
  it("fails closed for snapshot or resolver errors", async () => {
    reads.snapshot.mockRejectedValueOnce(Error("invalid projection"));
    expect((await getDashboardActor("user-a", "tenant-a")).permissionKeys).toEqual([]);
    expect(reads.permissions).not.toHaveBeenCalled();
    reads.permissions.mockRejectedValueOnce(Error("resolution failed"));
    expect((await getDashboardActor("user-a", "tenant-a")).permissionKeys).toEqual([]);
  });
  it("preserves the separate preview capacity membership gate and denies a revoked actor", async () => {
    reads.capacity.mockReturnValue(true);
    expect((await getDashboardActor("user-b", "tenant-a")).permissionKeys).toEqual(["platform.read", "tasks.view"]);
    expect(reads.membership).toHaveBeenCalledExactlyOnceWith(reads.db, "user-b", "tenant-a");
    expect(reads.snapshot).not.toHaveBeenCalled();
    reads.membership.mockResolvedValueOnce(null);
    expect((await getDashboardActor("user-b", "tenant-b")).permissionKeys).toEqual([]);
    expect(reads.permissions).toHaveBeenCalledExactlyOnceWith("user-b", "tenant-a");
  });
});
