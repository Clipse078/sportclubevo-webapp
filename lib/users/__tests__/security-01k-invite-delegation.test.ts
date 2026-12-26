import { beforeEach, describe, expect, it, vi } from "vitest";
import { DelegationForbiddenError } from "@/lib/roles/errors";

const mocks = vi.hoisted(() => ({
  assertTenantDelegationAllowed: vi.fn(),
  personFindUnique: vi.fn(),
  recent: vi.fn(),
  createToken: vi.fn(),
  membershipFindUnique: vi.fn(),
  userRoleFindFirst: vi.fn(),
  userRoleFindMany: vi.fn(),
}));

vi.mock("@/lib/roles/delegation", () => ({
  assertTenantDelegationAllowed: mocks.assertTenantDelegationAllowed,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    passwordResetToken: { findFirst: mocks.recent, create: mocks.createToken },
    person: { findUnique: mocks.personFindUnique },
    tenantMembership: { findUnique: mocks.membershipFindUnique },
    userRole: {
      findFirst: mocks.userRoleFindFirst,
      findMany: mocks.userRoleFindMany,
    },
  },
}));
vi.mock("@/lib/audit/log-action", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/roles/mutations", () => ({ setTenantUserRoles: vi.fn() }));
vi.mock("@/lib/roles/scoped-mutations", () => ({
  assignScopedRoleToUser: vi.fn(),
}));

import {
  invitePersonToTenant,
  resendTenantInvitation,
} from "@/lib/users/mutations";

describe("SECURITY-GO-LIVE-01K-A invite delegation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.userRoleFindFirst.mockResolvedValue(null);
    mocks.recent.mockResolvedValue(null);
  });

  it("rejects attached roles at the canonical subset boundary before onboarding writes", async () => {
    mocks.assertTenantDelegationAllowed.mockRejectedValueOnce(
      new DelegationForbiddenError(),
    );

    await expect(
      invitePersonToTenant("tenant-a", "person-a", "actor-a", {
        sendInvitation: false,
        issueInvitationToken: false,
        roleIds: ["strong-role"],
        scopedRoles: [
          { roleId: "foreign-role", orgUnitId: "org-unit-a" },
        ],
      }),
    ).rejects.toBeInstanceOf(DelegationForbiddenError);

    expect(mocks.assertTenantDelegationAllowed).toHaveBeenCalledWith({
      tenantId: "tenant-a",
      actorUserId: "actor-a",
      roleIds: ["strong-role", "foreign-role"],
    });
    expect(mocks.personFindUnique).not.toHaveBeenCalled();
  });

  it("rejects resend when the target's current role is stronger than the actor", async () => {
    mocks.membershipFindUnique.mockResolvedValueOnce({ isActive: false });
    mocks.userRoleFindMany.mockResolvedValueOnce([{ roleId: "strong-role" }]);
    mocks.assertTenantDelegationAllowed.mockRejectedValueOnce(
      new DelegationForbiddenError(),
    );

    await expect(
      resendTenantInvitation("tenant-a", "target-a", "actor-a"),
    ).rejects.toBeInstanceOf(DelegationForbiddenError);

    expect(mocks.assertTenantDelegationAllowed).toHaveBeenCalledWith({
      tenantId: "tenant-a",
      actorUserId: "actor-a",
      roleIds: ["strong-role"],
    });
    expect(mocks.createToken).not.toHaveBeenCalled();
  });

  it("checks the exact tenant cooldown before resolving grants or issuing a token", async () => {
    mocks.membershipFindUnique.mockResolvedValueOnce({ isActive: false });
    mocks.recent.mockResolvedValueOnce({ createdAt: new Date() });
    await expect(resendTenantInvitation("tenant-a", "target-a", "actor-a"))
      .rejects.toMatchObject({ code: "INVITATION_RESEND_COOLDOWN" });
    expect(mocks.recent).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "target-a", isInvitation: true, invitationTenantId: "tenant-a" },
    }));
    expect(mocks.assertTenantDelegationAllowed).not.toHaveBeenCalled();
    expect(mocks.createToken).not.toHaveBeenCalled();
  });
});
