// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  requireAnyPermission: vi.fn(),
  getRequestEffectivePermissions: vi.fn(),
  workspaceOverride: vi.fn(),
  getActiveTenant: vi.fn(),
}));

vi.mock("@/lib/permissions/require-any-permission", () => ({
  requireAnyPermission: mocks.requireAnyPermission,
}));
vi.mock("@/lib/communication/request-workspace-access", async () => {
  const { resolveLiveCommunicationHubCapabilityAccess } = await import("@/lib/communication/hub-access");
  return { getRequestCommunicationWorkspaceAccess: async (...args: unknown[]) => {
    const explicit = mocks.workspaceOverride(...args);
    if (explicit !== undefined) return explicit;
    const { tenant } = await mocks.getRequestEffectivePermissions(...args);
    return { tenantPermissions: tenant, access: resolveLiveCommunicationHubCapabilityAccess({
      tenant, denied: new Set(), legacyDomainAdmin: tenant.includes("users.manage_memberships"),
    }) };
  } };
});

vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: mocks.getRequestEffectivePermissions,
}));

vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.getActiveTenant }));

import CommunicationPage from "../page";
import { COMMUNICATION_HUB_ROUTE_PERMISSIONS } from "@/lib/communication/hub-access";
import { PERMISSIONS } from "@/lib/permissions/permissions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.workspaceOverride.mockReset();
  mocks.getActiveTenant.mockResolvedValue({ id: "tenant-test", key: "fc-test" });
  mocks.requireAnyPermission.mockResolvedValue({
    user: { id: "user-1", activeTenantId: "tenant-1" },
  });
  mocks.getRequestEffectivePermissions.mockResolvedValue({
    platform: [],
    tenant: [PERMISSIONS.USERS_MANAGE_MEMBERSHIPS],
  });
});

describe("Kommunikation module landing page", () => {
  it("exposes operational hub destinations for authorized tenant admins", async () => {
    render(await CommunicationPage({ searchParams: Promise.resolve({ view: "tools" }) }));

    expect(mocks.requireAnyPermission).toHaveBeenCalledWith(COMMUNICATION_HUB_ROUTE_PERMISSIONS);
    expect(screen.getByRole("heading", { level: 1, name: "Kommunikation" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Kommunikationscenter öffnen/i })).toHaveAttribute(
      "href",
      "/dashboard/communication/inbox",
    );
    expect(screen.getByRole("link", { name: /E-Mail-Absender öffnen/i })).toHaveAttribute(
      "href",
      "/dashboard/communication/email-sender",
    );
    expect(screen.getByRole("link", { name: /Zielgruppen öffnen/i })).toHaveAttribute(
      "href",
      "/dashboard/communication/zielgruppen",
    );
    expect(screen.getByRole("heading", { name: "Vorlagen" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Kommunikationscenter" })).toBeInTheDocument();
  });

  it("checks authorization before rendering the module shell", async () => {
    mocks.requireAnyPermission.mockRejectedValue(new Error("Forbidden"));
    await expect(CommunicationPage({ searchParams: Promise.resolve({ view: "tools" }) })).rejects.toThrow("Forbidden");
  });
});
