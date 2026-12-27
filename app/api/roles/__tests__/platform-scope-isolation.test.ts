/**
 * RPERM-05 — Platform isolation for the pre-existing /api/roles endpoints
 *
 * These endpoints predate RPERM-05 and are gated by USERS_MANAGE (a
 * PLATFORM permission), but previously queried ALL Role rows regardless of
 * scope — meaning a tenant-owned role id could be read or mutated through
 * the platform-only surface. This test locks in the RPERM-05 fix: every
 * lookup now filters `scope: "PLATFORM"`, so a tenant role id 404s here
 * exactly like a nonexistent id would.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePlatformApiPermission: vi.fn(),
  role: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  },
  transaction: vi.fn(),
  lock: vi.fn(),
  actorRoles: vi.fn(),
  actor: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/permissions/require-platform-api-permission", () => ({
  requirePlatformApiPermission: mocks.requirePlatformApiPermission,
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: { role: mocks.role, $transaction: mocks.transaction },
}));

vi.mock("@/lib/audit/security-events", () => ({ auditRejectedPrivilegedAction: vi.fn() }));

import { GET as listRoles, POST as createRole } from "@/app/api/roles/route";
import { PATCH as patchRole } from "@/app/api/roles/[id]/route";

function mockAuthorized() {
  mocks.requirePlatformApiPermission.mockResolvedValue({
    ok: true,
    status: 200,
    error: null,
    actorUserId: "platform-admin",
    session: { user: { id: "platform-admin", activeTenantId: null } },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.actor.mockResolvedValue({ isActive: true });
  mocks.actorRoles.mockResolvedValue([{ role: { key: "super_admin", rolePermissions: [
    { permission: { key: "users.manage", scope: "PLATFORM" } },
  ] } }]);
  mocks.role.findUnique.mockResolvedValue(null);
  mocks.transaction.mockImplementation(async cb => cb({
    $executeRawUnsafe: mocks.lock, role: mocks.role,
    user: { findUnique: mocks.actor }, userRole: { findMany: mocks.actorRoles },
    auditLog: { create: mocks.audit },
  }));
});

describe("GET /api/roles — platform scope filter", () => {
  it("queries only scope=PLATFORM roles", async () => {
    mockAuthorized();
    mocks.role.findMany.mockResolvedValue([]);

    await listRoles();

    expect(mocks.role.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { scope: "PLATFORM", tenantId: null } }),
    );
  });
});

describe("PATCH /api/roles/[id] — tenant-owned role id is rejected", () => {
  it("404s a role id belonging to a tenant (findFirst is scoped to PLATFORM)", async () => {
    mockAuthorized();
    // Simulating the DB correctly returning nothing because the role's
    // actual scope is TENANT — the query itself filters scope: "PLATFORM".
    mocks.role.findFirst.mockResolvedValue(null);

    const req = new Request("http://localhost/api/roles/tenant-role-1", {
      method: "PATCH",
      body: JSON.stringify({ name: "Hijacked", expectedUpdatedAt: "2026-12-27T00:00:00.000Z", canAccessVereinsleitung: false, canAttendVereinsleitungMeetings: false }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await patchRole(req as never, { params: Promise.resolve({ id: "tenant-role-1" }) });
    expect(res.status).toBe(404);
    expect(mocks.role.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "tenant-role-1", scope: "PLATFORM", tenantId: null } }),
    );
    expect(mocks.role.update).not.toHaveBeenCalled();
  });
});

const details = { name: "Fiktives Profil", description: "", canAccessVereinsleitung: false, canAttendVereinsleitungMeetings: false };
const version = "2026-12-27T00:00:00.000Z";
const role = { id: "synthetic-role", key: "fictional_profile", isSystem: false, isArchived: false, isTemplate: false,
  ...details, rolePermissions: [], updatedAt: new Date(version) };
const req = (body: object, method = "PATCH") => new Request("http://localhost/api/roles/synthetic-role",
  { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }) as never;
const ctx = { params: Promise.resolve({ id: "synthetic-role" }) };
it.each([
  { ...details },
  { ...details, expectedUpdatedAt: version, canAccessVereinsleitung: "false" },
  { ...details, expectedUpdatedAt: version, canAttendVereinsleitungMeetings: null },
])("rejects invalid or unreviewed metadata before starting a transaction", async body => {
  mockAuthorized();
  expect((await patchRole(req(body), ctx)).status).toBe(400);
  expect(mocks.transaction).not.toHaveBeenCalled();
});
it("rejects stale role metadata and makes no writes", async () => {
  mockAuthorized();
  mocks.role.findFirst.mockResolvedValue(role);
  expect((await patchRole(req({ ...details, expectedUpdatedAt: "2026-12-26T00:00:00.000Z" }), ctx)).status).toBe(409);
  expect(mocks.role.update).not.toHaveBeenCalled();
  expect(mocks.audit).not.toHaveBeenCalled();
});
it("denies unheld Vereinsleitung capability and revocation after route auth", async () => {
  mockAuthorized();
  mocks.actorRoles.mockResolvedValue([{ role: { key: "legacy_editor", rolePermissions: [
    { permission: { key: "users.manage", scope: "PLATFORM" } },
  ] } }]);
  mocks.role.findFirst.mockResolvedValue(role);
  expect((await patchRole(req({ ...details, expectedUpdatedAt: version, canAccessVereinsleitung: true }), ctx)).status).toBe(403);
  mocks.actorRoles.mockResolvedValue([]);
  expect((await patchRole(req({ ...details, expectedUpdatedAt: version }), ctx)).status).toBe(403);
  expect(mocks.role.update).not.toHaveBeenCalled();
});
it("allows reviewed metadata changes and audits the real actor under lock", async () => {
  mockAuthorized();
  mocks.role.findFirst.mockResolvedValue(role);
  mocks.role.update.mockResolvedValue({ ...role, name: "Neu" });
  expect((await patchRole(req({ ...details, name: "Neu", expectedUpdatedAt: version }), ctx)).status).toBe(200);
  expect(mocks.lock).toHaveBeenCalledBefore(mocks.role.findFirst);
  expect(mocks.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ actorUserId: "platform-admin", action: "PLATFORM_ROLE_UPDATE" }) });
});
it.each(["super_admin", "club_admin", "club_admin__x", "tenant_admin", "user"])("protects reserved key %s", async key => {
  mockAuthorized();
  expect((await createRole(req({ ...details, key }, "POST"))).status).toBe(409);
  expect(mocks.role.create).not.toHaveBeenCalled();
});
it("does not accept a tenant-owned or system role from the creation request", async () => {
  mockAuthorized();
  mocks.role.create.mockResolvedValue(role);
  expect((await createRole(req({ ...details, key: role.key, tenantId: "foreign", scope: "TENANT", isSystem: true }, "POST"))).status).toBe(201);
  expect(mocks.role.create).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ tenantId: null, scope: "PLATFORM", isSystem: false }),
  }));
});
