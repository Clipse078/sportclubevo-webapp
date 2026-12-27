import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireApiTenantPermissionContext: vi.fn(),
  getUserEffectiveAccessView: vi.fn(),
}));

vi.mock("@/lib/permissions/require-api-tenant-context", () => ({
  requireApiTenantPermissionContext: mocks.requireApiTenantPermissionContext,
}));

vi.mock("@/lib/roles/effective-access", () => ({
  getUserEffectiveAccessView: mocks.getUserEffectiveAccessView,
}));

import { GET } from "@/app/api/tenant/effective-access/route";
import { TENANT_ROLES_VIEW } from "@/lib/roles/access";

const SESSION_TENANT_ID = "tenant-session";

function mockAuthorized() {
  mocks.requireApiTenantPermissionContext.mockResolvedValue({
    ok: true,
    context: { tenantId: SESSION_TENANT_ID, actorUserId: "actor-1", tenantPermissionKeys: ["roles.view", "users.view"] },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/tenant/effective-access", () => {
  it("denies role-inspection-only access before loading identity or access details", async () => {
    mocks.requireApiTenantPermissionContext.mockResolvedValue({
      ok: true, context: { tenantId: SESSION_TENANT_ID, actorUserId: "actor-1", tenantPermissionKeys: ["roles.view"] },
    });
    const res = await GET(new NextRequest("http://localhost/api/tenant/effective-access?userId=fictional-target"));
    expect(res.status).toBe(403);
    expect(mocks.getUserEffectiveAccessView).not.toHaveBeenCalled();
  });

  it("denies revoked access without looking up a target", async () => {
    mocks.requireApiTenantPermissionContext.mockResolvedValue({ ok: false, status: 403, error: "Forbidden" });
    const res = await GET(new NextRequest("http://localhost/api/tenant/effective-access?userId=fictional-target"));
    expect(res.status).toBe(403);
    expect(mocks.getUserEffectiveAccessView).not.toHaveBeenCalled();
  });

  it("returns 400 when userId is missing", async () => {
    mockAuthorized();
    const res = await GET(new NextRequest("http://localhost/api/tenant/effective-access"));
    expect(res.status).toBe(400);
    expect(mocks.getUserEffectiveAccessView).not.toHaveBeenCalled();
  });

  it("returns 404 when the target user has no membership in the session's tenant", async () => {
    mockAuthorized();
    mocks.getUserEffectiveAccessView.mockResolvedValue(null);

    const res = await GET(
      new NextRequest("http://localhost/api/tenant/effective-access?userId=user-in-other-tenant"),
    );
    expect(res.status).toBe(404);
    expect(mocks.getUserEffectiveAccessView).toHaveBeenCalledWith(SESSION_TENANT_ID, "user-in-other-tenant");
  });

  it("returns the view on success, scoped to the session tenant", async () => {
    mockAuthorized();
    mocks.getUserEffectiveAccessView.mockResolvedValue({ user: { id: "user-1" } });

    const res = await GET(new NextRequest("http://localhost/api/tenant/effective-access?userId=user-1&tenantId=foreign"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.requireApiTenantPermissionContext).toHaveBeenCalledWith(TENANT_ROLES_VIEW);
    expect(body.view.user.id).toBe("user-1");
    expect(mocks.getUserEffectiveAccessView).toHaveBeenCalledWith(SESSION_TENANT_ID, "user-1");
  });
});
