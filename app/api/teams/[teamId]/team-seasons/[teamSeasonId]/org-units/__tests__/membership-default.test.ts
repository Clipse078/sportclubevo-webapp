// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  tenant: vi.fn(),
  legacySet: vi.fn(),
  readDefault: vi.fn(),
  setDefault: vi.fn(),
  audit: vi.fn(), membership: vi.fn(), rights: vi.fn(), transaction: vi.fn(), refresh: vi.fn(),
}));
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission: mocks.auth }));
vi.mock("@/lib/tenants/queries", () => ({ getTenantFromSession: mocks.tenant }));
vi.mock("@/lib/teams/team-season-service", () => ({ setTeamSeasonOrgUnit: mocks.legacySet }));
vi.mock("@/lib/people/team-placement-membership-default", () => ({
  getTeamPlacementMembershipDefault: mocks.readDefault,
  setTeamPlacementMembershipDefault: mocks.setDefault,
}));
vi.mock("@/lib/audit/audit-record", () => ({ writeAuditRecord: mocks.audit }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordSources: mocks.rights }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.refresh }));
const tx = { $queryRaw: mocks.membership };

import { GET, PATCH } from "../route";

const url = "http://fixture.local/api/teams/team-a/team-seasons/season-a/org-units";
const params = { teamId: "team-a", teamSeasonId: "season-a" };
const context = { params: Promise.resolve(params) };
const user = { id: "editor", activeTenantId: "tenant-a", activeMembershipId: "member-a" };
const tenant = { id: "tenant-a", key: "club-a" };
const patch = (body: object) => new NextRequest(url, {
  method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ ok: true, session: { user } });
  mocks.tenant.mockResolvedValue(tenant);
  mocks.membership.mockResolvedValue([{ key: "club-a" }]);
  mocks.rights.mockResolvedValue({ tenant: ["teams.manage"], denied: new Set() });
  mocks.transaction.mockImplementation(async fn => fn(tx));
  mocks.legacySet.mockResolvedValue({ ok: true, orgUnit: null });
  mocks.readDefault.mockResolvedValue({ ok: true, settings: null });
  mocks.setDefault.mockResolvedValue({ ok: true, overrideCategoryId: "category-a" });
});

it("reads only the session tenant placement with a private cache policy", async () => {
  const response = await GET(new NextRequest(url), context);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mocks.auth).toHaveBeenCalledExactlyOnceWith("teams.manage");
  expect(mocks.readDefault).toHaveBeenCalledExactlyOnceWith(tenant, user, params);
});

it("dispatches the explicit override without setting or clearing the primary organisation", async () => {
  const input = { action: "membership-default", orgUnitId: "org-a", categoryId: "category-a", expectedCategoryId: null };
  const response = await PATCH(patch(input), context);

  expect(await response.json()).toEqual({ overrideCategoryId: "category-a" });
  expect(mocks.setDefault).toHaveBeenCalledExactlyOnceWith(tenant, user, params, input);
  expect(mocks.legacySet).not.toHaveBeenCalled();
});

it("denies malformed override requests without entering the legacy clear path", async () => {
  expect((await PATCH(patch({ categoryId: "category-a" }), context)).status).toBe(400);
  expect((await PATCH(patch({ action: "membership-default", orgUnitId: "org-a" }), context)).status).toBe(400);
  expect(mocks.legacySet).not.toHaveBeenCalled();
  expect(mocks.setDefault).not.toHaveBeenCalled();
});

it("keeps the existing explicit organisation assignment path", async () => {
  expect((await PATCH(patch({ orgUnitId: null }), context)).status).toBe(200);
  expect(mocks.legacySet).toHaveBeenCalledExactlyOnceWith({ ...params, tenantId: "tenant-a", orgUnitId: null }, tx);
  expect(mocks.audit).toHaveBeenCalledWith(tx, expect.objectContaining({ tenantId: "tenant-a", actorUserId: "editor", entityType: "TeamSeasonOrgUnit" }));
  expect(mocks.setDefault).not.toHaveBeenCalled();
});

it.each([{}, [], { orgUnitId: 1 }, { orgUnitId: {} }, { orgUnitId: "org-a", tenantId: "foreign" }])("rejects omitted or malformed placement without clearing (%j)", async body => {
  expect((await PATCH(patch(body), context)).status).toBe(400);
  expect(mocks.legacySet).not.toHaveBeenCalled();
});
it("does not write placement after membership revocation", async () => {
  mocks.membership.mockResolvedValueOnce([]);
  expect((await PATCH(patch({ orgUnitId: "org-a" }), context)).status).toBe(403);
  expect(mocks.legacySet).not.toHaveBeenCalled();
});
it("does not write after fresh authority denial", async () => {
  mocks.rights.mockResolvedValueOnce({ tenant: ["teams.manage"], denied: new Set(["teams.manage"]) });
  expect((await PATCH(patch({ orgUnitId: "org-a" }), context)).status).toBe(403);
  expect(mocks.legacySet).not.toHaveBeenCalled();
});
it("denies impersonation for both placement and membership override", async () => {
  mocks.auth.mockResolvedValue({ ok: true, session: { user: { ...user, isImpersonating: true } } });
  expect((await PATCH(patch({ orgUnitId: "org-a" }), context)).status).toBe(403);
  expect((await PATCH(patch({ action: "membership-default", orgUnitId: "org-a", categoryId: null, expectedCategoryId: null }), context)).status).toBe(403);
  expect(mocks.legacySet).not.toHaveBeenCalled();
  expect(mocks.setDefault).not.toHaveBeenCalled();
});
it("does not refresh or return success when transactional audit fails", async () => {
  mocks.audit.mockRejectedValueOnce(new Error("audit unavailable"));
  expect((await PATCH(patch({ orgUnitId: "org-a" }), context)).status).toBe(500);
  expect(mocks.refresh).not.toHaveBeenCalled();
});
it("returns private success on explicit placement", async () => {
  mocks.legacySet.mockResolvedValueOnce({ ok: true, orgUnit: { id: "org-a", name: "A", key: "a" } });
  const response = await PATCH(patch({ orgUnitId: "org-a" }), context);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
});
