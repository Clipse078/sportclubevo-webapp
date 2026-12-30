import { beforeEach, expect, it, vi } from "vitest";
import { listAccessiblePageTree } from "../page-tree-service";
import { actorCanDiscoverPage } from "../page-visibility-service";
import type { TenantDocumentationActorContext } from "../authorization";

const db = vi.hoisted(() => ({
  tenantDocumentationPage: { findFirst: vi.fn(), findMany: vi.fn() },
  tenantDocumentationAccessGrant: { findMany: vi.fn() },
  orgUnit: { findMany: vi.fn() },
  $transaction: vi.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: db }));

const actor = (unit: string) => ({
  identity: { tenantId: "qa", userId: "u", personId: "p" },
  membership: { tenantId: "qa", orgUnitIds: new Set([unit]), teamIds: new Set(["blue"]) },
  permissionKeys: ["tenant_documentation.view"],
}) as unknown as TenantDocumentationActorContext;

const page = (id: string, parentId: string | null = null, published = true) => ({
  id, parentId, sortOrder: 1, title: id, slug: id, publishedVersionId: published ? "private-version" : null,
});
const grant = (pageId: string | null, orgUnitId: string | null) => ({
  resourceType: pageId ? "PAGE" : "SPACE", pageId, spaceId: pageId ? null : "s",
  subjectType: orgUnitId ? "ORG_UNIT" : "CLUB", orgUnitId, accessLevel: "VIEW",
});
beforeEach(() => {
  vi.resetAllMocks();
  db.orgUnit.findMany.mockResolvedValue([{ id: "junior", parentId: "sport" }]);
});

it("loads a thousand pages in two scoped reads plus one organisation lookup", async () => {
  const pages = [page("root"), ...Array.from({ length: 999 }, (_, i) => page(String(i), "root"))];
  db.tenantDocumentationPage.findMany.mockResolvedValue(pages);
  db.tenantDocumentationAccessGrant.findMany.mockResolvedValue([grant("root", "sport")]);
  const tree = await listAccessiblePageTree(actor("junior"), "s");
  expect(tree[0].children).toHaveLength(999);
  expect(JSON.stringify(tree)).not.toContain("private-version");
  expect(db.tenantDocumentationPage.findFirst).not.toHaveBeenCalled();
  expect(db.tenantDocumentationPage.findMany).toHaveBeenCalledTimes(1);
  expect(db.tenantDocumentationAccessGrant.findMany).toHaveBeenCalledTimes(1);
  expect(db.orgUnit.findMany).toHaveBeenCalledTimes(1);
  const scope = { tenantId: "qa", spaceId: "s", archivedAt: null, trashedAt: null };
  expect(db.tenantDocumentationPage.findMany.mock.calls[0][0].where).toEqual(scope);
  expect(db.tenantDocumentationAccessGrant.findMany.mock.calls[0][0].where).toEqual({
    tenantId: "qa", OR: [{ resourceType: "SPACE", spaceId: "s" }, { resourceType: "PAGE", page: scope }],
  });
  expect(db.$transaction).toHaveBeenCalledWith(expect.any(Array), { isolationLevel: "RepeatableRead" });
  expect(await listAccessiblePageTree(actor("other"), "s")).toEqual([]);
});

it("matches direct discovery for published and draft roots with mixed grants", async () => {
  const pages = [page("public"), page("restricted"), page("draft", null, false), page("team", null, false)];
  const grants = [grant(null, "sport"), grant("public", null), grant("restricted", "other"),
    { ...grant("team", null), subjectType: "TEAM", teamId: "blue", accessLevel: "EDIT" }];
  db.tenantDocumentationPage.findMany.mockResolvedValue(pages);
  db.tenantDocumentationPage.findFirst.mockImplementation(({where}) => ({
    ...pages.find(p => p.id === where.id), tenantId: "qa", spaceId: "s", archivedAt: null, trashedAt: null,
  }));
  db.tenantDocumentationAccessGrant.findMany.mockImplementation(({where}) => {
    if (where.OR?.[1].page) return grants;
    if (where.OR) return grants.filter(g => !g.pageId || g.pageId === where.OR[1].pageId);
    return grants.filter(g => g.pageId === (where.pageId ?? null));
  });
  for (const unit of ["junior", "sport", "other", "unrelated"]) {
    const user = actor(unit);
    const expected = [];
    for (const p of pages) if (await actorCanDiscoverPage(user, p.id)) expected.push(p.id);
    expect((await listAccessiblePageTree(user, "s")).map(p => p.id)).toEqual(expected);
  }
});

it("promotes explicitly accessible children without leaking hidden ancestors, handles cycles and checks absent ancestors", async () => {
  db.tenantDocumentationPage.findMany.mockResolvedValue([
    page("hidden"), page("child", "hidden"), page("a", "b"), page("b", "a"), page("outside", "archived"),
  ]);
  db.tenantDocumentationAccessGrant.findMany.mockResolvedValue([grant("hidden", "restricted"), grant("child", null)]);
  db.tenantDocumentationPage.findFirst.mockResolvedValue(null);
  const tree = await listAccessiblePageTree(actor("junior"), "s");
  expect(tree.map(({id,parentId}) => ({id,parentId}))).toEqual([{id:"child",parentId:null}]);
  expect(JSON.stringify(tree)).not.toContain("hidden");
  expect(db.tenantDocumentationPage.findFirst).toHaveBeenCalledTimes(1);
});

