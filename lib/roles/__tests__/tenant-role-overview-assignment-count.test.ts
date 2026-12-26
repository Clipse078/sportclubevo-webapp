import { afterEach, expect, it, vi } from "vitest";
import { getTenantRolesOverview } from "@/lib/roles/tenant-queries";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { role: { findMany } } }));

afterEach(() => vi.resetAllMocks());

it("counts only tenant-wide, non-template assignments for active users with active memberships in the exact tenant without loading any linked users", async () => {
  const updatedAt = new Date("2026-12-23T23:30:00.000Z");
  findMany.mockResolvedValueOnce([{
    id: "role-1", key: "trainer", name: "Trainer", description: null,
    isSystem: true, isArchived: false, updatedAt,
    _count: { rolePermissions: 2, userRoles: 15 },
  }]);
  expect(await getTenantRolesOverview("club-a")).toEqual([{
    id: "role-1", key: "trainer", name: "Trainer", description: null,
    isSystem: true, isArchived: false, updatedAt, permissionCount: 2, userCount: 15,
  }]);
  const [request] = findMany.mock.calls[0]!;
  expect(request.where).toEqual({ scope: "TENANT", tenantId: "club-a", isTemplate: false });
  expect(request.select).not.toHaveProperty("userRoles");
  expect(request.select._count.select.userRoles).toEqual({
    where: {
      tenantId: "club-a",
      orgUnitId: null,
      scopeMode: null,
      user: {
        isActive: true,
        tenantMemberships: { some: { tenantId: "club-a", isActive: true } },
      },
    },
  });
});
