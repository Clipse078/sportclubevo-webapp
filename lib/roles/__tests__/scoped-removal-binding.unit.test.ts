import { expect, it, vi } from "vitest";
import { removeScopedRoleAssignment } from "../scoped-mutations";

const f = vi.hoisted(() => ({ findFirst: vi.fn(), delete: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  userRole: f, role: { findFirst: async () => ({ id: "role" }) },
} }));
vi.mock("@/lib/audit/log-action", () => ({ logAction: f.audit }));
vi.mock("@/lib/roles/delegation", () => ({ assertTenantDelegationAllowed: vi.fn() }));

it.each(["other", "subject"])("binds scoped removal to the selected account (%s)", async userId => {
  vi.clearAllMocks();
  f.findFirst.mockResolvedValue({ id: "row", userId, orgUnitId: "unit", roleId: "role", role: { name: "R" } });
  const result = await removeScopedRoleAssignment({
    tenantId: "club", actorUserId: "admin", userRoleId: "row", expectedUserId: "subject",
  });
  expect(f.findFirst.mock.calls[0][0].where).toMatchObject({ tenantId: "club", userId: "subject", id: "row" });
  expect(result.removed).toBe(userId === "subject");
  expect(f.delete).toHaveBeenCalledTimes(Number(result.removed));
  expect(f.audit).toHaveBeenCalledTimes(Number(result.removed));
  if (result.removed) expect(f.delete).toHaveBeenCalledWith({ where: {
    id: "row", userId, tenantId: "club", orgUnitId: "unit", roleId: "role",
  } });
});
