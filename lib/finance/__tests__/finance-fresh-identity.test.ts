import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { FinanceDomainError } from "@/lib/finance/errors";

const mock = vi.hoisted(() => ({
  session: vi.fn(),
  tenant: vi.fn(),
  rights: vi.fn(),
  setup: vi.fn(),
  redirect: vi.fn((url: string) => { throw new Error("redirect:" + url); }),
}));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: mock.session }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mock.tenant }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordSources: mock.rights }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("next/navigation", () => ({ redirect: mock.redirect }));
vi.mock("@/lib/finance/server/workspace-setup", () => ({ financeWorkspaceSetup: mock.setup }));
import { loadFinanceReadIdentity, resolveFinanceIdentity } from "@/lib/finance/server/finance-identity";
import { loadFinanceActionContext } from "@/lib/finance/server/finance-page-context";

const tenant = { id: "fictional-a", key: "fictional-a-key" };
const session = (extra: Record<string, unknown> = {}) => ({ user: {
  id: "fictional-user", activeTenantId: tenant.id,
  permissionKeys: [P.FINANCE_VIEW, P.FINANCE_ADMIN], // deliberately stale
  ...extra,
} });
const rights = (keys: string[] = [P.FINANCE_VIEW], denied: string[] = [], platform: string[] = []) =>
  ({ tenant: keys, denied: new Set(denied), platform });

describe("finance exact-tenant live authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.session.mockResolvedValue(session());
    mock.tenant.mockResolvedValue(tenant);
    mock.rights.mockResolvedValue(rights());
  });
  it("allows existing finance.view without requiring admin; editor actions skip workspace setup", async () => {
    const ctx = await loadFinanceActionContext();
    expect(ctx).toMatchObject({ tenantId: tenant.id, userId: "fictional-user" });
    expect([...ctx.permissionKeys]).toEqual([P.FINANCE_VIEW]);
    expect(mock.rights).toHaveBeenCalledWith({}, { tenantId: tenant.id, tenantKey: tenant.key, userId: "fictional-user" });
    expect(mock.setup).not.toHaveBeenCalled();
  });
  it("uses the effective identity, not the platform impersonator, for authorized read only", async () => {
    mock.session.mockResolvedValue(session({ effectiveUserId: "fictional-target", actorUserId: "fictional-user", isImpersonating: true }));
    const { ctx } = await resolveFinanceIdentity("read");
    expect(ctx.userId).toBe("fictional-target");
    expect(mock.rights).toHaveBeenCalledWith({}, { tenantId: tenant.id, tenantKey: tenant.key, userId: "fictional-target" });
    await expect(loadFinanceActionContext()).rejects.toMatchObject({ status: 403 });
    expect(mock.rights).toHaveBeenCalledTimes(1);
  });
  it.each([{isImpersonating: true}, {effectiveUserId: "other"}, {actorUserId: "other"}])("rejects write-capable impersonation: %o", async extra => {
    mock.session.mockResolvedValue(session(extra));
    await expect(loadFinanceActionContext()).rejects.toMatchObject({ status: 403 });
    expect(mock.rights).not.toHaveBeenCalled();
  });
  it("observes revocation on the next action even with stale session rights", async () => {
    await expect(loadFinanceActionContext()).resolves.toBeDefined();
    mock.rights.mockResolvedValue(rights([]));
    await expect(loadFinanceActionContext()).rejects.toBeInstanceOf(FinanceDomainError);
    expect(mock.rights).toHaveBeenCalledTimes(2);
  });
  it("requires active membership even for platform grant", async () => {
    mock.rights.mockResolvedValue(null);
    await expect(loadFinanceActionContext()).rejects.toMatchObject({ status: 403 });
  });
  it("does not reuse foreign tenant context", async () => {
    mock.tenant.mockResolvedValue({ id: "foreign", key: "foreign" });
    await expect(loadFinanceActionContext()).rejects.toMatchObject({ status: 403 });
    expect(mock.rights).not.toHaveBeenCalled();
  });
  it("applies an explicit DENY even when platform also grants the exact right", async () => {
    mock.rights.mockResolvedValue(rights([P.FINANCE_ADMIN], [P.FINANCE_VIEW], [P.FINANCE_VIEW]));
    await expect(loadFinanceActionContext()).rejects.toMatchObject({ status: 403 });
    mock.rights.mockResolvedValue(rights([P.FINANCE_VIEW], [P.FINANCE_ADMIN], [P.FINANCE_ADMIN]));
    expect([...(await loadFinanceActionContext()).permissionKeys]).toEqual([P.FINANCE_VIEW]);
  });
  it("preserves the existing settings-only admin entry condition", async () => {
    mock.rights.mockResolvedValue(rights([P.FINANCE_ADMIN]));
    await expect(resolveFinanceIdentity("action", [P.FINANCE_VIEW, P.FINANCE_ADMIN])).resolves.toBeDefined();
    await expect(loadFinanceActionContext()).rejects.toMatchObject({ status: 403 });
  });
  it("redirects render-only guests to login and forbidden members to dashboard", async () => {
    mock.session.mockResolvedValue(null);
    await expect(loadFinanceReadIdentity()).rejects.toThrow("redirect:/login");
    mock.session.mockResolvedValue(session());
    mock.rights.mockResolvedValue(null);
    await expect(loadFinanceReadIdentity()).rejects.toThrow("redirect:/dashboard");
  });
});
