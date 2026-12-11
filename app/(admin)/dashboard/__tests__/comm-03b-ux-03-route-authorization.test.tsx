import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
  getEffectivePermissions: vi.fn(),
  getActiveTenant: vi.fn(),
  getEmailSenderSettings: vi.fn(),
  requireSponsorRouteAccess: vi.fn(),
  listSponsorOrganisationsForTenant: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: mocks.notFound,
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({
    getEffectivePermissions: mocks.getEffectivePermissions,
  }),
}));
vi.mock("@/lib/tenants/active-tenant", () => ({
  getActiveTenant: mocks.getActiveTenant,
}));
vi.mock("@/lib/communication/email-sender-service", () => ({
  getTenantEmailSenderSettings: mocks.getEmailSenderSettings,
}));
vi.mock("@/lib/sponsoring/sponsor-route-access", () => ({
  requireSponsorRouteAccess: mocks.requireSponsorRouteAccess,
}));
vi.mock("@/lib/sponsoring/sponsor-organisation-service", () => ({
  listSponsorOrganisationsForTenant: mocks.listSponsorOrganisationsForTenant,
}));

import CommunicationPage from "@/app/(admin)/dashboard/communication/page";
import EmailSenderPage from "@/app/(admin)/dashboard/communication/email-sender/page";
import SponsoringPage from "@/app/(admin)/dashboard/sponsoring/page";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const TENANT_ID = "tenant-fc-allschwil";
const CLUB_ADMIN_SESSION = {
  user: {
    id: "fc-allschwil-club-admin",
    activeTenantId: TENANT_ID,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue(CLUB_ADMIN_SESSION);
  mocks.redirect.mockImplementation((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  });
  mocks.notFound.mockImplementation(() => {
    throw new Error("NOT_FOUND");
  });
  mocks.getActiveTenant.mockResolvedValue({
    id: TENANT_ID,
    name: "FC Allschwil",
  });
  mocks.getEmailSenderSettings.mockResolvedValue({
    displayName: "FC Allschwil",
    emailAddress: "info@fcallschwil.ch",
    providerStatus: "VERIFIED",
    activeSource: "TENANT",
    activeFrom: "FC Allschwil <info@fcallschwil.ch>",
    platformFallbackActive: false,
  });
  mocks.requireSponsorRouteAccess.mockResolvedValue({
    userId: CLUB_ADMIN_SESSION.user.id,
    tenant: { id: TENANT_ID, key: "fc-allschwil", name: "FC Allschwil" },
    authorization: {
      canViewSponsorData: true,
      canSelectSponsorAudience: true,
      canManageSponsorData: true,
    },
  });
  mocks.listSponsorOrganisationsForTenant.mockResolvedValue([]);
});

describe("COMM-03B-UX-03 runtime route authorization", () => {
  it("allows an FC Allschwil-style tenant Club Admin to remain on the Kommunikation landing page", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({
      platform: [],
      tenant: [PERMISSIONS.USERS_MANAGE_MEMBERSHIPS],
    });

    await expect(CommunicationPage()).resolves.toBeTruthy();

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.getEffectivePermissions).toHaveBeenCalledWith({
      userId: CLUB_ADMIN_SESSION.user.id,
      tenantId: TENANT_ID,
    });
  });

  it("allows an FC Allschwil-style tenant Club Admin to remain on the Sponsoring landing page", async () => {
    await expect(SponsoringPage()).resolves.toBeTruthy();
    expect(mocks.requireSponsorRouteAccess).toHaveBeenCalled();
    expect(mocks.listSponsorOrganisationsForTenant).toHaveBeenCalledWith(TENANT_ID);
  });

  it("still redirects an unauthorized user away from the Kommunikation landing page", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({
      platform: [],
      tenant: [PERMISSIONS.USERS_VIEW],
    });

    await expect(CommunicationPage()).rejects.toThrow("REDIRECT:/dashboard");
    expect(mocks.redirect).toHaveBeenCalledWith("/dashboard");
  });

  it("still redirects an unauthorized user away from the Sponsoring landing page", async () => {
    mocks.requireSponsorRouteAccess.mockImplementation(async () => {
      throw new Error("REDIRECT:/dashboard");
    });

    await expect(SponsoringPage()).rejects.toThrow("REDIRECT:/dashboard");
  });

  it("allows the tenant Club Admin to manage the active tenant's sender identity", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({
      platform: [],
      tenant: [PERMISSIONS.USERS_MANAGE_MEMBERSHIPS],
    });

    await expect(EmailSenderPage()).resolves.toBeTruthy();

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.getActiveTenant).toHaveBeenCalledOnce();
    expect(mocks.getEmailSenderSettings).toHaveBeenCalledWith(TENANT_ID);
  });

  it("denies sender settings before tenant data is loaded when tenant administration is absent", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({
      platform: [],
      tenant: [PERMISSIONS.USERS_VIEW],
    });

    await expect(EmailSenderPage()).rejects.toThrow("REDIRECT:/dashboard");
    expect(mocks.getActiveTenant).not.toHaveBeenCalled();
    expect(mocks.getEmailSenderSettings).not.toHaveBeenCalled();
  });
});
