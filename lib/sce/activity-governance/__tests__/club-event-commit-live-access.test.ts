import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), userFindUnique: vi.fn(), membershipFindFirst: vi.fn(),
  hasPermission: vi.fn(), getActiveTenant: vi.fn(), resolvePerson: vi.fn(),
  getRequestEffectivePermissions: vi.fn(), resolveGovernance: vi.fn(), commit: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { user: { findUnique: mocks.userFindUnique }, tenantMembership: { findFirst: mocks.membershipFindFirst } },
}));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({ hasPermission: mocks.hasPermission }),
}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: mocks.getRequestEffectivePermissions,
}));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.getActiveTenant }));
vi.mock("@/lib/sce/activity-governance/persistence/resolve-person-id", () => ({
  resolvePersonIdForUser: mocks.resolvePerson,
}));
vi.mock("@/lib/sce/activity-governance/persistence/resolve-person-effective-governance", () => ({
  resolvePersonEffectiveActivityGovernance: mocks.resolveGovernance,
}));
vi.mock("@/lib/club-events/composer/club-event-commit-service", () => ({
  commitClubEventComposerDraft: mocks.commit,
}));
import { POST } from "@/app/api/club-events/composer/commit/route";

const tenantId = "synthetic-tenant", userId = "synthetic-user";
const actor = { id: userId, effectiveUserId: userId, actorUserId: userId,
  activeTenantId: tenantId, isImpersonating: false,
  permissionKeys: [PERMISSIONS.EVENTS_PUBLISH_WEBSITE] };
const req = () => new Request("http://localhost/api/test", {
  method: "POST", body: JSON.stringify({ payload: { title: "Synthetic event" } }),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: actor });
  mocks.userFindUnique.mockResolvedValue({ isActive: true });
  mocks.membershipFindFirst.mockResolvedValue({ id: "synthetic-membership" });
  mocks.hasPermission.mockResolvedValue(true);
  mocks.getActiveTenant.mockResolvedValue({ id: tenantId, timezone: "Europe/Zurich" });
  mocks.resolvePerson.mockResolvedValue("synthetic-person");
  mocks.getRequestEffectivePermissions.mockResolvedValue({ platform: [], tenant: [PERMISSIONS.EVENTS_MANAGE] });
  mocks.resolveGovernance.mockResolvedValue({ mayCreate: true, publicationAuthority: "APPROVAL_REQUIRED" });
  mocks.commit.mockResolvedValue({ outcome: "SUBMITTED_FOR_APPROVAL" });
});

describe("club event composer current actor rights", () => {
  it("uses live tenant permissions for the policy, not cached publication keys", async () => {
    expect((await POST(req())).status).toBe(200);
    expect(mocks.resolveGovernance).toHaveBeenCalledWith({
      tenantId, personId: "synthetic-person", activityType: "CLUB_EVENT",
      heldPermissions: new Set([PERMISSIONS.EVENTS_MANAGE]),
    });
    expect(mocks.commit).toHaveBeenCalledWith(expect.objectContaining({
      tenantId, actorUserId: userId,
      effectiveGovernance: expect.objectContaining({ publicationAuthority: "APPROVAL_REQUIRED" }),
    }));
  });
  it("denies revocation between the gate and the current policy read", async () => {
    mocks.getRequestEffectivePermissions.mockResolvedValue({ platform: [PERMISSIONS.EVENTS_MANAGE], tenant: [] });
    expect((await POST(req())).status).toBe(403);
    expect(mocks.resolveGovernance).not.toHaveBeenCalled();
    expect(mocks.commit).not.toHaveBeenCalled();
  });
  it("denies a mismatched tenant", async () => {
    mocks.getActiveTenant.mockResolvedValue({ id: "other-tenant" });
    expect((await POST(req())).status).toBe(403);
    expect(mocks.resolvePerson).not.toHaveBeenCalled();
    expect(mocks.commit).not.toHaveBeenCalled();
  });
  it("denies impersonation", async () => {
    mocks.auth.mockResolvedValue({ user: { ...actor, isImpersonating: true } });
    expect((await POST(req())).status).toBe(403);
    expect(mocks.commit).not.toHaveBeenCalled();
  });
});
