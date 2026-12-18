import { beforeEach, expect, it, vi } from "vitest";
import News from "@/app/(admin)/dashboard/website/news/page";
import Pages from "@/app/(admin)/dashboard/website/pages/page";

const checks = vi.hoisted(() => ({
  tenant: vi.fn(async () => ({ id: "club", approvedDataOnly: true })),
  writeNews: vi.fn(() => true),
  deletion: vi.fn(async () => false),
}));
vi.mock("@/lib/permissions/require-any-permission", () => ({
  requireAnyPermission: async () => ({ user: { id: "editor" } }),
}));
vi.mock("@/lib/permissions/content-view-access", () => ({ sessionCanWriteNews: checks.writeNews }));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireTenantContext: checks.tenant }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({ hasTenantDeletionAuthority: checks.deletion }),
}));
vi.mock("@/components/admin/news/NewsArticleCreateTrigger", () => ({ default: "button" }));
vi.mock("@/components/admin/news/NewsArticleList", () => ({ default: "div" }));
vi.mock("@/components/admin/pages/WebsitePageCreateTrigger", () => ({ default: "button" }));
vi.mock("@/components/admin/pages/WebsitePageList", () => ({ default: "div" }));
vi.mock("@/components/admin/cms/WebsiteWorkspaceTabs", () => ({ WebsiteWorkspaceTabs: "div" }));
vi.mock("@/components/ui/page", () => ({ PageShell: "div" }));
vi.mock("@/components/ui/patterns/ListPagePattern", () => ({ ListPagePattern: "div" }));

beforeEach(() => { vi.clearAllMocks(); });

for (const page of [News, Pages]) {
  it.each([true, false])(page.name + " uses the active club review policy %s", async approvedDataOnly => {
    checks.tenant.mockResolvedValueOnce({ id: "club", approvedDataOnly });
    const list = (await page()).props.children.props;
    expect(checks.tenant).toHaveBeenCalledOnce();
    expect(list.headerActions.props.requiresReview).toBe(approvedDataOnly);
    expect(checks.deletion).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "club", userId: "editor" }));
    expect(list.children.props.canDelete).toBe(false);
  });

  it(page.name + " stops if the active club is unavailable", async () => {
    checks.tenant.mockRejectedValueOnce(new Error("missing tenant"));
    await expect(page()).rejects.toThrow("missing tenant");
    expect(checks.deletion).not.toHaveBeenCalled();
  });
}

it("skips edit controls and the deletion check for read-only news access", async () => {
  checks.writeNews.mockReturnValueOnce(false);
  const list = (await News()).props.children.props;
  expect(list.headerActions).toBeUndefined();
  expect(list.children.props.readOnly).toBe(true);
  expect(checks.deletion).not.toHaveBeenCalled();
});
