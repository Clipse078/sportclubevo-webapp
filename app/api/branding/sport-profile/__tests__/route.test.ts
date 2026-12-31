import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PATCH } from "../route";

const mocks = vi.hoisted(() => ({
  check: vi.fn(), context: vi.fn(), rights: vi.fn(), update: vi.fn(),
  transaction: vi.fn(), audit: vi.fn(), revalidate: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission: mocks.check }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordPermissions: mocks.rights,
}));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.context }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/audit/audit-record", () => ({ writeAuditRecord: mocks.audit }));

const ownUser = { id: "local-operator", activeTenantId: "local-tenant" };
const tenant = { id: "local-tenant", key: "sample-club" };
const database = { tenant: { updateMany: mocks.update } };
const permitted = { tenant: [PERMISSIONS.USERS_MANAGE_MEMBERSHIPS], platform: [] };
const expected = { expectedSportCategory: "FOOTBALL", sportCategory: "MULTISPORT" };

function request(body: unknown) {
  return new Request("http://localhost/api/branding/sport-profile", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

describe("tenant sport settings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.check.mockResolvedValue({ ok: true, session: { user: ownUser } });
    mocks.context.mockResolvedValue(tenant);
    mocks.rights.mockResolvedValue(permitted);
    mocks.update.mockResolvedValue({ count: 1 });
    mocks.transaction.mockImplementation(fn => fn(database));
  });

  it("changes only the matching active tenant sport, audits atomically and invalidates the two existing pages", async () => {
    const response = await PATCH(request(expected));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ sportCategory: "MULTISPORT" });
    expect(mocks.check).toHaveBeenCalledWith(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS);
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
    expect(mocks.rights).toHaveBeenCalledWith(database, { tenantId: tenant.id, tenantKey: tenant.key, userId: ownUser.id });
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: tenant.id, key: tenant.key, status: "ACTIVE", sportCategory: "FOOTBALL" },
      data: { sportCategory: "MULTISPORT" },
    });
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(database, expect.objectContaining({
      tenantId: tenant.id, actorUserId: ownUser.id, effectiveUserId: ownUser.id, entityId: tenant.id,
      action: "SPORT_PROFILE_UPDATE", beforeJson: { sportCategory: "FOOTBALL" },
      afterJson: { sportCategory: "MULTISPORT" },
    }));
    expect(mocks.revalidate.mock.calls).toEqual([["/dashboard/admin/branding"], ["/dashboard/infoboard"]]);
  });

  it("lets a club explicitly choose neutral presentation and omits raw legacy values from audit", async () => {
    const response = await PATCH(request({ expectedSportCategory: "Local legacy fixture", sportCategory: null }));
    expect(await response.json()).toEqual({ sportCategory: null });
    expect(mocks.audit).toHaveBeenCalledWith(database, expect.objectContaining({
      beforeJson: { sportCategory: "LEGACY" }, afterJson: { sportCategory: null },
    }));
  });

  it.each([
    { ...expected, tenantId: "other" },
    { ...expected, sportCategory: "unconfigured-kind" },
    { ...expected, sportCategory: "FOOTBALL" },
    { sportCategory: "FOOTBALL" },
    null,
  ])("rejects invalid or out-of-scope input %j before reading or writing tenant data", async body => {
    expect((await PATCH(request(body))).status).toBe(400);
    expect(mocks.context).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it.each([
    { ...ownUser, isImpersonating: true },
    { ...ownUser, effectiveUserId: "another-operator" },
    { ...ownUser, actorUserId: "another-operator" },
    { ...ownUser, activeTenantId: undefined },
  ])("declines substituted or missing session scope", async user => {
    mocks.check.mockResolvedValue({ ok: true, session: { user } });
    expect((await PATCH(request(expected))).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("preserves the existing authentication denial", async () => {
    mocks.check.mockResolvedValue({ ok: false, status: 401, error: "Anmeldung erforderlich." });
    expect((await PATCH(request(expected))).status).toBe(401);
    expect(mocks.context).not.toHaveBeenCalled();
  });

  it("refuses a resolved tenant that differs from the session", async () => {
    mocks.context.mockResolvedValue({ ...tenant, id: "other-tenant" });
    expect((await PATCH(request(expected))).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("denies revoked tenant permissions even in a platform session with the named grant", async () => {
    mocks.rights.mockResolvedValue({ tenant: [], platform: permitted.tenant });
    expect((await PATCH(request(expected))).status).toBe(403);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("reports a stale expected value without auditing or invalidating caches", async () => {
    mocks.update.mockResolvedValue({ count: 0 });
    expect((await PATCH(request(expected))).status).toBe(409);
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("offers a conflict response on a concurrent transaction", async () => {
    mocks.transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("local conflict", {
      code: "P2034", clientVersion: "fixture",
    }));
    expect((await PATCH(request(expected))).status).toBe(409);
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("does not confirm or invalidate pages when the mandatory audit fails", async () => {
    mocks.audit.mockRejectedValue(new Error("fixture failure"));
    expect((await PATCH(request(expected))).status).toBe(500);
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
