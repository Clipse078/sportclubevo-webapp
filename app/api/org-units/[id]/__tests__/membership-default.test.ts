// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  rights: vi.fn(),
  tenant: vi.fn(),
  transaction: vi.fn(),
  findUnit: vi.fn(),
  findCategory: vi.fn(),
  updateUnit: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission: mocks.authorize }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordPermissions: mocks.rights }));
vi.mock("@/lib/tenants/queries", () => ({ getTenantFromSession: mocks.tenant }));
vi.mock("@/lib/org/queries", () => ({ getOrgUnitById: vi.fn() }));
vi.mock("@/lib/audit/audit-record", () => ({ writeAuditRecord: mocks.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { PUT } from "../route";

const scope = { params: Promise.resolve({ id: "unit-a" }) };
const actor = { id: "fixture", activeTenantId: "tenant-a" };
const unit = {
  id: "unit-a",
  tenantId: "tenant-a",
  parentId: null,
  status: "ACTIVE",
  archivedAt: null,
  level: 0,
  defaultMembershipCategoryId: null,
};
const request = (body: unknown) => new NextRequest("http://fixture.local/api/org-units/unit-a", {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorize.mockResolvedValue({ ok: true, session: { user: actor } });
  mocks.rights.mockResolvedValue({
    tenant: [PERMISSIONS.ORG_MANAGE, PERMISSIONS.PEOPLE_MANAGE, PERMISSIONS.USERS_MANAGE_MEMBERSHIPS],
    platform: [],
  });
  mocks.tenant.mockResolvedValue({ id: "tenant-a", key: "tenant-a" });
  mocks.transaction.mockImplementation(run => run({
    orgUnit: { findUnique: mocks.findUnit, update: mocks.updateUnit },
    membershipCategory: { findFirst: mocks.findCategory },
  }));
  mocks.findUnit.mockResolvedValue(unit);
  mocks.findCategory.mockResolvedValue({ id: "category-a" });
  mocks.updateUnit.mockResolvedValue({ ...unit, defaultMembershipCategoryId: "category-a" });
});

it("saves an active, same-tenant default and audits its previous and new value", async () => {
  const response = await PUT(request({ defaultMembershipCategoryId: "category-a", expectedDefaultMembershipCategoryId: null }), scope);

  expect(response.status).toBe(200);
  expect(mocks.transaction).toHaveBeenCalledExactlyOnceWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(mocks.findCategory).toHaveBeenCalledExactlyOnceWith({
    where: { id: "category-a", tenantId: "tenant-a", archivedAt: null },
    select: { id: true },
  });
  expect(mocks.updateUnit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    where: expect.objectContaining({ id: "unit-a", tenantId: "tenant-a" }),
    data: expect.objectContaining({ defaultMembershipCategoryId: "category-a" }),
  }));
  expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.any(Object), expect.objectContaining({
    moduleKey: "org",
    beforeJson: expect.objectContaining({ defaultMembershipCategoryId: null }),
    afterJson: expect.objectContaining({ defaultMembershipCategoryId: "category-a" }),
  }));
});

it("rejects stale settings and inactive or foreign categories", async () => {
  mocks.findCategory.mockResolvedValueOnce(null);
  expect((await PUT(request({ defaultMembershipCategoryId: "category-b", expectedDefaultMembershipCategoryId: null }), scope)).status).toBe(404);
  expect((await PUT(request({ defaultMembershipCategoryId: "category-a", expectedDefaultMembershipCategoryId: "previous" }), scope)).status).toBe(409);
  mocks.findUnit.mockResolvedValueOnce({ ...unit, status: "ARCHIVED" });
  expect((await PUT(request({ defaultMembershipCategoryId: "category-a", expectedDefaultMembershipCategoryId: null }), scope)).status).toBe(409);
  expect(mocks.updateUnit).not.toHaveBeenCalled();
  expect(mocks.audit).not.toHaveBeenCalled();
});

it("rejects global permissions and impersonation for a new category default", async () => {
  mocks.rights.mockResolvedValueOnce({
    tenant: [PERMISSIONS.ORG_MANAGE],
    platform: [PERMISSIONS.PEOPLE_MANAGE, PERMISSIONS.USERS_MANAGE_MEMBERSHIPS],
  });
  const payload = { defaultMembershipCategoryId: "category-a", expectedDefaultMembershipCategoryId: null };
  expect((await PUT(request(payload), scope)).status).toBe(403);
  mocks.authorize.mockResolvedValueOnce({ ok: true, session: { user: { ...actor, isImpersonating: true } } });
  expect((await PUT(request(payload), scope)).status).toBe(403);
  expect(mocks.updateUnit).not.toHaveBeenCalled();
});

it("preserves existing ordinary edit authority and skips category writes", async () => {
  mocks.rights.mockResolvedValueOnce({ tenant: [PERMISSIONS.ORG_MANAGE], platform: [] });
  expect((await PUT(request({ name: "Junioren" }), scope)).status).toBe(200);
  expect(mocks.findCategory).not.toHaveBeenCalled();
  expect(mocks.updateUnit.mock.calls[0][0].data).not.toHaveProperty("defaultMembershipCategoryId");
});

it("clears an older archived default explicitly without deleting the category", async () => {
  mocks.findUnit.mockResolvedValueOnce({ ...unit, defaultMembershipCategoryId: "old-category" });
  mocks.updateUnit.mockResolvedValueOnce(unit);

  const response = await PUT(request({
    defaultMembershipCategoryId: null,
    expectedDefaultMembershipCategoryId: "old-category",
  }), scope);
  expect(response.status).toBe(200);
  expect(mocks.findCategory).not.toHaveBeenCalled();
  expect(mocks.updateUnit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    data: expect.objectContaining({ defaultMembershipCategoryId: null }),
  }));
});
