/**
 * RPERM-05 — /api/tenant/roles/[id]/members route tests
 *
 * Verifies request/response plumbing and domain-error → HTTP mapping for
 * the tenant role assignment endpoint. Business logic itself (idempotency,
 * last-required-admin guard, membership validation) is covered by
 * lib/roles/__tests__/rperm-05-mutations.test.ts against a live database —
 * this file only asserts the route delegates correctly and maps errors.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireApiTenantPermissionContext: vi.fn(),
  getTenantRoleDetail: vi.fn(),
  assignTenantRoleToUser: vi.fn(),
  removeTenantRoleAssignment: vi.fn(),
}));

vi.mock("@/lib/permissions/require-api-tenant-context", () => ({
  requireApiTenantPermissionContext: mocks.requireApiTenantPermissionContext,
}));

vi.mock("@/lib/roles/tenant-queries", () => ({
  getTenantRoleDetail: mocks.getTenantRoleDetail,
}));

vi.mock("@/lib/roles/mutations", () => ({
  assignTenantRoleToUser: mocks.assignTenantRoleToUser,
  removeTenantRoleAssignment: mocks.removeTenantRoleAssignment,
}));

import { DELETE, GET, POST } from "@/app/api/tenant/roles/[id]/members/route";
import { InactiveMembershipError, LastRequiredAdminError } from "@/lib/roles/errors";
import { NextRequest } from "next/server";
import { TENANT_ROLES_ASSIGN, TENANT_ROLES_VIEW } from "@/lib/roles/access";

const SESSION_TENANT_ID = "tenant-session";
const ACTOR_USER_ID = "actor-1";
const ROLE_ID = "role-1";

function mockAuthorized() {
  mocks.requireApiTenantPermissionContext.mockResolvedValue({
    ok: true,
    context: { tenantId: SESSION_TENANT_ID, actorUserId: ACTOR_USER_ID, tenantPermissionKeys: ["roles.assign"] },
  });
}

function ctx() {
  return { params: Promise.resolve({ id: ROLE_ID }) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/tenant/roles/[id]/members", () => {
  it("assigns using the session-derived tenantId, never a body-supplied one", async () => {
    mockAuthorized();
    mocks.assignTenantRoleToUser.mockResolvedValue({ assigned: true });

    const req = new NextRequest("http://localhost/api/tenant/roles/role-1/members", {
      method: "POST",
      body: JSON.stringify({ userId: "user-1", tenantId: "attacker-tenant" }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req, ctx());
    const body = await res.json();

    expect(mocks.requireApiTenantPermissionContext).toHaveBeenCalledWith(TENANT_ROLES_ASSIGN);
    expect(mocks.assignTenantRoleToUser).toHaveBeenCalledWith({
      tenantId: SESSION_TENANT_ID,
      roleId: ROLE_ID,
      userId: "user-1",
      actorUserId: ACTOR_USER_ID,
    });
    expect(body.assigned).toBe(true);
  });

  it("maps InactiveMembershipError to 409", async () => {
    mockAuthorized();
    mocks.assignTenantRoleToUser.mockRejectedValue(new InactiveMembershipError());

    const req = new NextRequest("http://localhost/api/tenant/roles/role-1/members", {
      method: "POST",
      body: JSON.stringify({ userId: "user-1" }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req, ctx());
    const body = await res.json();
    expect(res.status).toBe(409);
    expect(body.code).toBe("INACTIVE_MEMBERSHIP");
  });

  it("returns 400 when userId is missing", async () => {
    mockAuthorized();
    const req = new NextRequest("http://localhost/api/tenant/roles/role-1/members", {
      method: "POST",
      body: JSON.stringify({}),
      headers: { "Content-Type": "application/json" },
    });
    const res = await POST(req, ctx());
    expect(res.status).toBe(400);
    expect(mocks.assignTenantRoleToUser).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/tenant/roles/[id]/members", () => {
  it("maps LastRequiredAdminError to 409", async () => {
    mockAuthorized();
    mocks.removeTenantRoleAssignment.mockRejectedValue(new LastRequiredAdminError());

    const req = new NextRequest(
      "http://localhost/api/tenant/roles/role-1/members?userId=user-1",
      { method: "DELETE" },
    );
    const res = await DELETE(req, ctx());
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.code).toBe("LAST_REQUIRED_ADMIN");
  });

  it("delegates removal with the session-derived tenantId", async () => {
    mockAuthorized();
    mocks.removeTenantRoleAssignment.mockResolvedValue({ removed: true });

    const req = new NextRequest(
      "http://localhost/api/tenant/roles/role-1/members?userId=user-1",
      { method: "DELETE" },
    );
    await DELETE(req, ctx());

    expect(mocks.requireApiTenantPermissionContext).toHaveBeenCalledWith(TENANT_ROLES_ASSIGN);
    expect(mocks.removeTenantRoleAssignment).toHaveBeenCalledWith({
      tenantId: SESSION_TENANT_ID,
      roleId: ROLE_ID,
      userId: "user-1",
      actorUserId: ACTOR_USER_ID,
    });
  });
});

describe("GET /api/tenant/roles/[id]/members identity access", () => {
  it("role inspection alone cannot load member identities", async () => {
    mocks.requireApiTenantPermissionContext.mockResolvedValue({
      ok: true, context: { tenantId: SESSION_TENANT_ID, actorUserId: ACTOR_USER_ID, tenantPermissionKeys: ["roles.view"] },
    });
    const response = await GET(new NextRequest("http://localhost/api/tenant/roles/role-1/members"), ctx());
    expect(response.status).toBe(403);
    expect(mocks.requireApiTenantPermissionContext).toHaveBeenCalledWith(TENANT_ROLES_VIEW);
    expect(mocks.getTenantRoleDetail).not.toHaveBeenCalled();
  });

  it("explicit identity access only reads the verified active tenant and does not cache the response", async () => {
    mocks.requireApiTenantPermissionContext.mockResolvedValue({
      ok: true, context: { tenantId: SESSION_TENANT_ID, actorUserId: ACTOR_USER_ID, tenantPermissionKeys: ["roles.view", "users.view"] },
    });
    const assignedUsers = [{ userId: "fictional-user" }];
    mocks.getTenantRoleDetail.mockResolvedValue({ assignedUsers });
    const response = await GET(new NextRequest("http://localhost/api/tenant/roles/role-1/members?tenantId=foreign"), ctx());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.getTenantRoleDetail).toHaveBeenCalledWith(SESSION_TENANT_ID, ROLE_ID, true);
    expect(await response.json()).toEqual({ users: assignedUsers });
  });

  it("revoked or denied assignment cannot reach either mutation", async () => {
    mocks.requireApiTenantPermissionContext.mockResolvedValue({ ok: false, status: 403, error: "Forbidden" });
    const post = new NextRequest("http://localhost/api/tenant/roles/role-1/members", {
      method: "POST", body: JSON.stringify({ userId: "fictional-user" }),
    });
    expect((await POST(post, ctx())).status).toBe(403);
    expect((await DELETE(new NextRequest("http://localhost/api/tenant/roles/role-1/members?userId=fictional-user", { method: "DELETE" }), ctx())).status).toBe(403);
    expect(mocks.assignTenantRoleToUser).not.toHaveBeenCalled();
    expect(mocks.removeTenantRoleAssignment).not.toHaveBeenCalled();
  });
});
