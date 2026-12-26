import type { Prisma } from "@prisma/client";
import { beforeEach, expect, test, vi } from "vitest";
import { PERMISSIONS as P } from "../permissions";
import { tenantAdminChange } from "../tenant-admin-change";
import type { Review } from "../access-matrix";

const mock = vi.hoisted(() => ({ fresh: vi.fn(), audit: vi.fn() }));
vi.mock("../services/effective-permission-resolver", () => ({ readFreshRecordPermissions: mock.fresh }));
vi.mock("@/lib/audit/audit-record", () => ({ writeAuditRecord: mock.audit }));

const keys = [P.USERS_VIEW, P.USERS_MANAGE_MEMBERSHIPS].sort();
const permissions = keys.map(key => ({ permission: { key, scope: "TENANT", grantableByAdmin: true } }));
let assigned: boolean;
let backup: boolean;
const create = vi.fn(async () => { assigned = true; });
const remove = vi.fn(async () => { assigned = false; });
const tx = {
  role: { findFirst: async () => ({ id: "admin", rolePermissions: permissions }) },
  userRole: {
    findFirst: async () => assigned ? { id: "row" } : null,
    findMany: async ({ where }: { where: { userId: unknown } }) =>
      typeof where.userId !== "string" ? [{ userId: "backup" }] :
        assigned ? [{ id: "row", roleId: "admin", role: { rolePermissions: permissions } }] : [],
    create, delete: remove,
  },
  userPermissionOverride: { findMany: async () => [] },
} as unknown as Prisma.TransactionClient;
const state = () => ({
  review: { tenantId: "club", userId: "person", role: assigned ? "TENANT_ADMIN" : "USER",
    revision: "v1", canChangeAdmin: true } as Review,
  membershipId: "member", tenantKey: "example", held: keys,
});
beforeEach(() => {
  vi.resetAllMocks();
  assigned = false;
  backup = true;
  mock.fresh.mockImplementation(async (_tx, { userId }) => ({
    tenant: (userId === "backup" ? backup : assigned) ? keys : [], platform: [],
  }));
});
async function preview() {
  const result = await tenantAdminChange(tx, "actor", state(), null);
  if (!("preview" in result) || !result.preview) throw new Error("Expected preview");
  return result.preview;
}

test("promotion previews the exact delta and audits only on confirmation", async () => {
  const plan = await preview();
  expect(plan.added).toEqual(keys);
  expect(create).not.toHaveBeenCalled();
  expect(mock.audit).not.toHaveBeenCalled();
  expect(await tenantAdminChange(tx, "actor", state(), plan.revision)).toEqual({ saved: true });
  expect(create).toHaveBeenCalledWith({ data: { tenantId: "club", userId: "person", roleId: "admin" } });
  expect(mock.audit).toHaveBeenCalledOnce();
});

test("demotion rechecks the other administrator's effective access", async () => {
  assigned = true;
  const plan = await preview();
  expect(plan.removed).toEqual(keys);
  backup = false;
  expect(await tenantAdminChange(tx, "actor", state(), plan.revision)).toHaveProperty("error");
  expect(remove).not.toHaveBeenCalled();
  backup = true;
  expect(await tenantAdminChange(tx, "actor", state(), plan.revision)).toEqual({ saved: true });
  expect(remove).toHaveBeenCalledOnce();
});

test("self, changed membership, unheld permissions and platform identities cannot be promoted", async () => {
  const plan = await preview();
  for (const [actor, patch] of [["person", {}], ["actor", { membershipId: "new" }], ["actor", { held: [] }]] as const) {
    expect(await tenantAdminChange(tx, actor, { ...state(), ...patch }, plan.revision)).toHaveProperty("error");
  }
  mock.fresh.mockResolvedValue({ platform: ["platform"], tenant: [] });
  expect(await tenantAdminChange(tx, "actor", state(), plan.revision)).toHaveProperty("error");
  expect(create).not.toHaveBeenCalled();
});

test("audit failure escapes the transaction callback for rollback", async () => {
  const plan = await preview();
  mock.audit.mockRejectedValue(new Error("audit"));
  await expect(tenantAdminChange(tx, "actor", state(), plan.revision)).rejects.toThrow("audit");
});
