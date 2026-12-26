import { expect, it, vi } from "vitest";
import { removeScopedRoleAssignment } from "../scoped-mutations";

const f = vi.hoisted(() => ({ findFirst: vi.fn(), delete: vi.fn(), audit: vi.fn() }));
import { prisma } from "@/lib/db/prisma";
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  $transaction: async (fn: (client: unknown) => Promise<unknown>) => fn(prisma),
  userRole: f, role: { findFirst: async () => ({ id: "role" }) },
} }));
vi.mock("@/lib/audit/log-action", () => ({ requestAuditIdentity: async (input: unknown) => input, writeAuditRecord: f.audit }));
vi.mock("@/lib/roles/delegation", () => ({ assertTenantDelegationAllowed: vi.fn() }));

it.each(["other", "subject"])("binds scoped removal to the selected account (%s)", async userId => {
  vi.clearAllMocks();
  f.findFirst.mockResolvedValue({ id: "row", userId, scopeMode: "THIS_ORG_UNIT", orgUnitId: "unit", roleId: "role", role: { name: "R" } });
  const result = await removeScopedRoleAssignment({
    tenantId: "club", actorUserId: "admin", userRoleId: "row", expectedUserId: "subject",
  });
  expect(f.findFirst.mock.calls[0][0].where).toMatchObject({ tenantId: "club", userId: "subject", id: "row" });
  expect(result.removed).toBe(userId === "subject");
  expect(f.delete).toHaveBeenCalledTimes(Number(result.removed));
  expect(f.audit).toHaveBeenCalledTimes(Number(result.removed));
  if (result.removed) expect(f.delete).toHaveBeenCalledWith({ where: {
    id: "row", userId, tenantId: "club", scopeMode: "THIS_ORG_UNIT", orgUnitId: "unit", roleId: "role",
  } });
});
