import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as detail } from "../[id]/route";
import { GET as members } from "../[id]/members/route";
import { GET as permissions } from "../[id]/permissions/route";

const f = vi.hoisted(() => ({ auth: vi.fn(), membership: vi.fn(), effective: vi.fn(), roles: vi.fn(), detail: vi.fn(), catalog: vi.fn() }));
vi.mock("@/auth", () => ({ auth: f.auth }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { tenantMembership: { findFirst: f.membership }, userRole: { findMany: f.roles } } }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ createEffectivePermissionResolver: () => ({ getEffectivePermissions: f.effective }) }));
vi.mock("@/lib/roles/tenant-queries", () => ({ getTenantRoleDetail: f.detail, getTenantPermissionCatalog: f.catalog }));
vi.mock("@/lib/roles/mutations", () => ({}));
vi.mock("@/lib/audit/security-events", () => ({}));
const context = () => ({ params: Promise.resolve({ id: "role" }) });
const request = () => new NextRequest("http://localhost/api/tenant/roles/role");
const member = { id: "fictional-member", firstName: "Test", email: "fixture@example.test" };
beforeEach(() => {
  vi.resetAllMocks();
  f.auth.mockResolvedValue({ user: { id: "actor", activeTenantId: "club" } });
  f.membership.mockResolvedValue({ id: "membership" });
  f.roles.mockResolvedValue([]);
  f.effective.mockResolvedValue({ tenant: ["roles.view"], platform: [] });
  f.detail.mockImplementation(async (_tenant, _role, show) => ({ id: "role", assignedUserCount: 1, assignedUsers: show ? [member] : [], permissions: [], lockedPermissionKeys: [] }));
  f.catalog.mockResolvedValue([]);
});

it("only reads the assignment count for a read-only role viewer; no personal data reaches the API", async () => {
  const response = await detail(request(), context());
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect((await response.json()).role).toMatchObject({ assignedUserCount: 1, assignedUsers: [] });
  expect(f.detail).toHaveBeenCalledWith("club", "role", false);
});
it("denies the separate member endpoint before looking up a role for the read-only viewer", async () => {
  expect((await members(request(), context())).status).toBe(403);
  expect(f.detail).not.toHaveBeenCalled();
});
it("does not treat platform-only identity permissions as explicit tenant identity access", async () => {
  f.effective.mockResolvedValue({ tenant: ["roles.view"], platform: ["users.manage"] });
  expect((await members(request(), context())).status).toBe(403);
  expect(f.detail).not.toHaveBeenCalled();
});
it("allows an authorised tenant manager to inspect member identities", async () => {
  f.effective.mockResolvedValue({ tenant: ["roles.manage"], platform: [] });
  const res = await members(request(), context());
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect((await res.json()).users).toEqual([member]);
  expect(f.detail).toHaveBeenCalledWith("club", "role", true);
});
it("the permission catalogue never fetches identity rows, even for a manager", async () => {
  f.effective.mockResolvedValue({ tenant: ["roles.manage"], platform: [] });
  expect((await permissions(request(), context())).status).toBe(200);
  expect(f.detail).toHaveBeenCalledWith("club", "role");
});
it("rejects an absent selected tenant membership before any read", async () => {
  f.membership.mockResolvedValue(null);
  expect((await detail(request(), context())).status).toBe(403);
  expect(f.detail).not.toHaveBeenCalled();
});
