import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActiveTenantId: vi.fn(),
  requireAnyPermission: vi.fn(),
  getRequestEffectivePermissions: vi.fn(),
  getEligibleTenantMembers: vi.fn(),
}));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireActiveTenantId: mocks.requireActiveTenantId }));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: mocks.requireAnyPermission }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({ getRequestEffectivePermissions: mocks.getRequestEffectivePermissions }));
vi.mock("@/lib/roles/tenant-queries", () => ({ getEligibleTenantMembers: mocks.getEligibleTenantMembers }));
vi.mock("@/components/admin/roles/EffectiveAccessViewer", () => ({
  default: ({ members }: { members: { userId: string; firstName: string; lastName: string; email: string }[] }) =>
    <div>{members.map(member => <p key={member.userId}>{member.firstName} {member.lastName} {member.email}</p>)}</div>,
}));

import Page from "../page";
import { TENANT_ROLES_VIEW } from "@/lib/roles/access";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireActiveTenantId.mockResolvedValue("tenant-a");
  mocks.requireAnyPermission.mockResolvedValue({ user: { id: "actor", effectiveUserId: "effective-user" } });
  mocks.getRequestEffectivePermissions.mockResolvedValue({ tenant: ["roles.view"] });
  mocks.getEligibleTenantMembers.mockResolvedValue([{ userId: "fictional-user", firstName: "Fictional", lastName: "Member", email: "person@example.invalid" }]);
});

describe("Effective access page identity boundary", () => {
  it("denies role inspection alone without retrieving account identities", async () => {
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("Personendetails nicht freigegeben");
    expect(html).not.toContain("person@example.invalid");
    expect(mocks.getEligibleTenantMembers).not.toHaveBeenCalled();
    expect(mocks.requireAnyPermission).toHaveBeenCalledWith(TENANT_ROLES_VIEW, "tenant-a");
    expect(mocks.getRequestEffectivePermissions).toHaveBeenCalledWith("effective-user", "tenant-a");
  });

  it("loads eligible identities only after current tenant identity authority", async () => {
    mocks.getRequestEffectivePermissions.mockResolvedValue({ tenant: ["roles.view", "users.view"] });
    const html = renderToStaticMarkup(await Page());
    expect(mocks.getEligibleTenantMembers).toHaveBeenCalledExactlyOnceWith("tenant-a");
    expect(html).toContain("person@example.invalid");
  });

  it("does not retrieve details when the base role permission was revoked", async () => {
    mocks.requireAnyPermission.mockRejectedValue(new Error("forbidden"));
    await expect(Page()).rejects.toThrow("forbidden");
    expect(mocks.getRequestEffectivePermissions).not.toHaveBeenCalled();
    expect(mocks.getEligibleTenantMembers).not.toHaveBeenCalled();
  });
});
