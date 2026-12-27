import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getEffectivePermissions: vi.fn(),
  isPlatformSuperAdmin: vi.fn(),
  isTenantClubAdmin: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordSources: async () => {
    const effective = await mocks.getEffectivePermissions();
    return effective && { denied: new Set(), ...effective };
  },
  createEffectivePermissionResolver: () => ({
    getEffectivePermissions: mocks.getEffectivePermissions,
  }),
}));
vi.mock("@/lib/teams/team-document-auth", () => ({
  isPlatformSuperAdmin: mocks.isPlatformSuperAdmin,
  isTenantClubAdmin: mocks.isTenantClubAdmin,
}));

import { resolveSponsorAudienceAuthorization } from "@/lib/sponsoring/sponsor-authorization";
import { PERMISSIONS } from "@/lib/permissions/permissions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isPlatformSuperAdmin.mockResolvedValue(false);
  mocks.isTenantClubAdmin.mockResolvedValue(false);
});

describe("resolveSponsorAudienceAuthorization manage gate", () => {
  it("grants manage only with sponsoring.manage", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({
      tenant: [PERMISSIONS.SPONSORING_VIEW],
      platform: [],
    });

    const auth = await resolveSponsorAudienceAuthorization({
      tenantId: "t1",
      tenantKey: "fc-allschwil",
      userId: "u1",
    });

    expect(auth.canViewSponsorData).toBe(true);
    expect(auth.canManageSponsorData).toBe(false);
  });

  it("grants manage for club admin without explicit sponsoring.manage", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({ tenant: [], platform: [] });
    mocks.isTenantClubAdmin.mockResolvedValue(true);

    const auth = await resolveSponsorAudienceAuthorization({
      tenantId: "t1",
      tenantKey: "fc-allschwil",
      userId: "u1",
    });

    expect(auth.canManageSponsorData).toBe(true);
  });
});