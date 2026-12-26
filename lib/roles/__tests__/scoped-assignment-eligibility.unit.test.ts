import { beforeEach, expect, it, vi } from "vitest";
import { assignScopedRoleToUser } from "../scoped-mutations";

const f = vi.hoisted(() => ({
  role: vi.fn(), unit: vi.fn(), member: vi.fn(), existing: vi.fn(), create: vi.fn(), audit: vi.fn(),
}));
import { prisma } from "@/lib/db/prisma";
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  $transaction: async (fn: (client: unknown) => Promise<unknown>) => fn(prisma),
  role: { findFirst: f.role }, tenant: { findUnique: async () => ({ key: "club" }) },
  orgUnit: { findFirst: f.unit }, tenantMembership: { findUnique: f.member },
  userRole: { findFirst: f.existing, create: f.create },
} }));
vi.mock("@/lib/audit/log-action", () => ({ requestAuditIdentity: async (input: unknown) => input, writeAuditRecord: f.audit }));
vi.mock("@/lib/roles/delegation", () => ({ assertTenantDelegationAllowed: vi.fn() }));

const input = { tenantId: "club", userId: "person", actorUserId: "admin", roleId: "coach", orgUnitId: "F2" };
beforeEach(() => {
  vi.resetAllMocks();
  f.role.mockResolvedValue({ id: "coach", key: "coach" });
  f.unit.mockResolvedValue({ id: "F2", name: "F2" });
  f.member.mockResolvedValue({ id: "membership" });
  f.create.mockResolvedValue({ id: "new" });
});

it("only assigns non-template roles to active members and active units", async () => {
  await expect(assignScopedRoleToUser(input)).resolves.toEqual({ assigned: true, userRoleId: "new" });
  expect(f.role.mock.calls[0][0].where).toMatchObject({ tenantId: "club", scope: "TENANT", isTemplate: false });
  expect(f.unit.mock.calls[0][0].where).toEqual({ id: "F2", tenantId: "club", status: "ACTIVE", archivedAt: null });
  expect(f.member.mock.calls[0][0].where).toEqual({
    tenantId_userId: { tenantId: "club", userId: "person" }, isActive: true,
    user: { isActive: true }, tenant: { status: "ACTIVE" },
  });
  expect(f.create.mock.calls[0][0].data.scopeMode).toBe("THIS_ORG_UNIT");
  expect(f.audit).toHaveBeenCalledTimes(1);
});

it.each(["role", "unit", "member"] as const)("rejects an ineligible %s", async key => {
  f[key].mockResolvedValue(null);
  await expect(assignScopedRoleToUser(input)).rejects.toThrow();
  expect(f.create).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});

it("accepts an exact repeat but reports a conflicting scope without changing it", async () => {
  f.existing.mockResolvedValue({ id: "current", scopeMode: "THIS_ORG_UNIT_AND_DESCENDANTS" });
  await expect(assignScopedRoleToUser(input)).rejects.toThrow(/anderen Geltungsbereich/);
  await expect(assignScopedRoleToUser({ ...input, scopeMode: "THIS_ORG_UNIT_AND_DESCENDANTS" }))
    .resolves.toEqual({ assigned: false, userRoleId: "current" });
  expect(f.create).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});
