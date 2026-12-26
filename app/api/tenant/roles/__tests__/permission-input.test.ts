import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../route";
import { PATCH } from "../[id]/route";
import { PUT } from "../[id]/permissions/route";

const f = vi.hoisted(() => ({ save: vi.fn(), create: vi.fn(), details: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/roles/api-context", () => ({
  requireTenantRoleApiContext: async () => ({
    ok: true, context: { tenantId: "club", actorUserId: "actor" },
  }),
}));
vi.mock("@/lib/roles/tenant-queries", () => ({}));
vi.mock("@/lib/roles/mutations", () => ({
  setTenantRolePermissions: f.save, createTenantRole: f.create, updateTenantRoleDetails: f.details,
}));
vi.mock("@/lib/audit/security-events", () => ({ auditRejectedPrivilegedAction: f.audit }));

const request = (method: string, body: unknown) => new NextRequest("http://localhost/api/tenant/roles", {
  method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
});
const ctx = () => ({ params: Promise.resolve({ id: "role" }) });

beforeEach(() => {
  vi.resetAllMocks();
  f.save.mockResolvedValue({ permissionKeys: [] });
  f.create.mockResolvedValue({ id: "role" });
  f.details.mockResolvedValue({ id: "role" });
});

it.each([null, {}, { permissionKeys: null }, { permissionKeys: [null] },
  { permissionKeys: ["roles.view", 1] }, { permissionKeys: [""] },
  { permissionKeys: [" roles.view "] }, { permissionKeys: ["roles.view", "roles.view"] }])
  ("rejects malformed replacement %j without changing permissions", async body => {
    const result = await PUT(request("PUT", body), ctx());
    expect(result.status).toBe(400);
    expect(f.save).not.toHaveBeenCalled();
    expect(f.audit).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: "club", actorUserId: "actor", reasonCode: "VALIDATION_ERROR",
    }));
  });

it("preserves the distinction between invalid input and deliberate empty replacement", async () => {
  expect((await PUT(request("PUT", { permissionKeys: [], expectedPermissionKeys: ["roles.view"] }), ctx())).status).toBe(200);
  expect(f.save).toHaveBeenCalledWith({
    tenantId: "club", actorUserId: "actor", roleId: "role", permissionKeys: [], expectedPermissionKeys: ["roles.view"],
  });
});

it.each([null, [42], ["roles.view", false], ["  "], ["roles.view", "roles.view"]])
  ("also rejects malformed role creation permissions %j", async value => {
    expect((await POST(request("POST", { name: "Coach", permissionKeys: value }))).status).toBe(400);
    expect(f.create).not.toHaveBeenCalled();
  });

it("accepts an intentionally empty new role without trusting body tenant", async () => {
  expect((await POST(request("POST", { name: "Coach", tenantId: "other" }))).status).toBe(201);
  expect(f.create).toHaveBeenCalledWith(expect.objectContaining({
    tenantId: "club", actorUserId: "actor", permissionKeys: [],
  }));
});

it.each([undefined, null, [42], [""]])("requires a valid reviewed baseline (%j)", async expectedPermissionKeys => {
  const result = await PUT(request("PUT", { permissionKeys: [], expectedPermissionKeys }), ctx());
  expect(result.status).toBe(400);
  expect(f.save).not.toHaveBeenCalled();
});

const detailsBaseline = { expectedUpdatedAt: "2026-12-27T00:00:00.000Z", expectedPermissionKeys: ["teams.manage"] };
it.each([null, [], { name: "New" }, { ...detailsBaseline, name: 123 },
  { ...detailsBaseline, description: {} }, { ...detailsBaseline, isArchived: "false" },
  { ...detailsBaseline, expectedUpdatedAt: "invalid" }, { ...detailsBaseline, expectedPermissionKeys: [false] }])
  ("rejects malformed role details %j without mutating", async body => {
    expect((await PATCH(request("PATCH", body), ctx())).status).toBe(400);
    expect(f.details).not.toHaveBeenCalled();
  });
it("passes the reviewed role lifecycle baseline without trusting body tenant/user", async () => {
  const result = await PATCH(request("PATCH", { ...detailsBaseline, isArchived: false, tenantId: "foreign", actorUserId: "other" }), ctx());
  expect(result.status).toBe(200);
  expect(f.details).toHaveBeenCalledWith({ ...detailsBaseline, tenantId: "club", actorUserId: "actor", roleId: "role", isArchived: false, name: undefined, description: undefined });
});
