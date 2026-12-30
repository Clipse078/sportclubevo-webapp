import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { GET as treeGet } from "@/app/api/tenant-documentation/spaces/[spaceId]/tree/route";
import { POST as pagePost } from "@/app/api/tenant-documentation/spaces/[spaceId]/pages/route";
import { GET as searchGet } from "@/app/api/tenant-documentation/search/route";
import { requireTenantDocumentationApiActor, requireTenantDocumentationReadActor } from "../tenant-documentation-api-actor";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth: holder.auth }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Disposable DB unavailable");
    return holder.db;
  },
}));

const keys = [
  PERMISSIONS.TENANT_DOCUMENTATION_VIEW,
  PERMISSIONS.TENANT_DOCUMENTATION_EDIT,
  PERMISSIONS.TENANT_DOCUMENTATION_PUBLISH,
  PERMISSIONS.TENANT_DOCUMENTATION_MANAGE,
] as const;
const labels = ["reader", "editor", "publisher", "manager"] as const;
let fixture: Awaited<ReturnType<typeof accessDatabase>>;

function signedIn(userId: string, tenantId: string | null = "alpha", effectiveUserId?: string) {
  // Stale token keys must never confer access.
  holder.auth.mockResolvedValue({ user: { id: userId, activeTenantId: tenantId, effectiveUserId, permissionKeys: keys } });
}
const tree = (spaceId: string) => treeGet(new Request("https://fixture.invalid/tree"), {
  params: Promise.resolve({ spaceId }),
});
const search = () => searchGet(new NextRequest("https://fixture.invalid/search?q=handbook"));

beforeAll(async () => {
  fixture = await accessDatabase();
  holder.db = fixture.db;
  const db = fixture.db;
  await db.tenant.createMany({ data: ["alpha", "beta"].map(id => ({ id, key: id, name: id })) });
  await db.user.createMany({ data: [...labels, "none", "denied", "revoked"].map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id, passwordHash: "fixture-not-a-login",
  })) });
  await db.tenantMembership.createMany({ data: [...labels, "none", "denied", "revoked"].map(userId => ({
    userId, tenantId: "alpha", isActive: userId !== "revoked",
  })) });
  await db.tenantMembership.create({ data: { userId: "none", tenantId: "beta" } });
  for (const [index, key] of keys.entries()) {
    const label = labels[index];
    await db.permission.create({ data: { id: label, key, name: key, module: "TENANT_DOCUMENTATION", scope: "TENANT" } });
    await db.role.create({ data: { id: label, tenantId: "alpha", scope: "TENANT", key: label, name: label } });
    await db.rolePermission.create({ data: { roleId: label, permissionId: label } });
    await db.userRole.create({ data: { userId: label, roleId: label, tenantId: "alpha" } });
  }
  await db.userRole.createMany({ data: ["denied", "revoked"].map(userId => ({ userId, roleId: "editor", tenantId: "alpha" })) });
  await db.userPermissionOverride.create({ data: { tenantId: "alpha", userId: "denied", permissionId: "reader", effect: "DENY" } });
  await db.tenantDocumentationSpace.createMany({ data: [
    { id: "open", tenantId: "alpha", slug: "open", title: "Open" },
    { id: "empty", tenantId: "alpha", slug: "empty", title: "Empty" },
    { id: "restricted", tenantId: "alpha", slug: "restricted", title: "Restricted title" },
    { id: "restricted-empty", tenantId: "alpha", slug: "restricted-empty", title: "Restricted empty title" },
    { id: "shared", tenantId: "alpha", slug: "shared", title: "Shared title" },
    { id: "foreign", tenantId: "beta", slug: "foreign", title: "Foreign title" },
  ] });
  await db.orgUnit.create({ data: { id: "private-org", tenantId: "alpha", name: "Private", key: "private", type: "DEPARTMENT" } });
  await db.tenantDocumentationAccessGrant.createMany({ data: ["restricted", "restricted-empty", "shared"].map(spaceId => ({
    tenantId: "alpha", resourceType: "SPACE", spaceId, subjectType: "ORG_UNIT", orgUnitId: "private-org", accessLevel: "VIEW",
  })) });
  for (const [id, tenantId, spaceId] of [
    ["visible", "alpha", "open"], ["hidden", "alpha", "restricted"], ["foreign-page", "beta", "foreign"],
    ["shared-page", "alpha", "shared"],
  ]) {
    await db.tenantDocumentationPage.create({ data: { id, tenantId, spaceId, slug: id, title: id + " handbook" } });
    await db.tenantDocumentationPageVersion.create({ data: {
      id: id + "-v1", tenantId, pageId: id, versionNumber: 1, contentJson: {}, plainText: id + " handbook",
    } });
    await db.tenantDocumentationPage.update({ where: { id }, data: { publishedVersionId: id + "-v1" } });
  }
  await db.tenantDocumentationAccessGrant.create({ data: {
    tenantId: "alpha", resourceType: "PAGE", pageId: "shared-page", subjectType: "CLUB", accessLevel: "VIEW",
  } });
}, 45_000);
afterAll(async () => { if (fixture) await fixture.close(); });

it.each(labels)("permits %s to read the scoped tree and published search", async label => {
  signedIn(label);
  const access = await requireTenantDocumentationReadActor();
  expect(access.ok).toBe(true);
  if (access.ok) expect(access.permissionKeys).toEqual([keys[labels.indexOf(label)]]);
  const response = await tree("open");
  expect(response.status).toBe(200);
  expect((await response.json()).tree.map((p: {id: string}) => p.id)).toEqual(["visible"]);
  const results = await search();
  expect(results.status).toBe(200);
  expect((await results.json()).hits.map((p: {pageId: string}) => p.pageId).sort()).toEqual(["shared-page", "visible"]);
});

it("rejects anonymous and missing exact-tenant sessions on both routes", async () => {
  holder.auth.mockResolvedValue(null);
  expect((await tree("open")).status).toBe(401);
  expect((await search()).status).toBe(401);
  signedIn("editor", null);
  expect((await tree("open")).status).toBe(403);
  expect((await search()).status).toBe(403);
});

it.each(["none", "denied", "revoked"])("denies %s despite stale token permissions", async userId => {
  signedIn(userId);
  expect((await tree("open")).status).toBe(403);
  expect((await search()).status).toBe(403);
});

it("rejects wrong-tenant membership and uses only the effective actor", async () => {
  signedIn("editor", "beta");
  expect((await tree("foreign")).status).toBe(403);
  signedIn("editor", "alpha", "none");
  expect((await search()).status).toBe(403);
});

it("returns an identical not-found shape for hidden, foreign and missing spaces; allows an accessible empty space", async () => {
  signedIn("reader");
  for (const id of ["restricted", "restricted-empty", "foreign", "missing"]) {
    const response = await tree(id);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  }
  const response = await tree("empty");
  expect(response.status).toBe(200);
  expect((await response.json()).tree).toEqual([]);
  const shared = await tree("shared");
  expect(shared.status).toBe(200);
  expect((await shared.json()).tree.map((p: {id: string}) => p.id)).toEqual(["shared-page"]);
});

it("does not relax existing edit, publish or manage mutation checks", async () => {
  signedIn("reader");
  for (const key of keys.slice(1)) {
    expect(await requireTenantDocumentationApiActor(key)).toMatchObject({ ok: false, status: 403 });
  }
  signedIn("editor");
  expect(await requireTenantDocumentationApiActor()).toMatchObject({ ok: false, status: 403 });
  expect(await requireTenantDocumentationApiActor(PERMISSIONS.TENANT_DOCUMENTATION_PUBLISH)).toMatchObject({ ok: false, status: 403 });
  expect(await fixture.db.tenantDocumentationAccessGrant.count()).toBe(4);
  expect(await fixture.db.tenantDocumentationPageVersion.count()).toBe(4);
});

it("observes a membership revocation and explicit VIEW denial without a new session", async () => {
  signedIn("publisher");
  expect((await search()).status).toBe(200);
  await fixture.db.tenantMembership.update({
    where: { tenantId_userId: { tenantId: "alpha", userId: "publisher" } },
    data: { isActive: false },
  });
  expect((await search()).status).toBe(403);
  signedIn("manager");
  expect((await tree("open")).status).toBe(200);
  await fixture.db.userPermissionOverride.create({
    data: { tenantId: "alpha", userId: "manager", permissionId: "reader", effect: "DENY" },
  });
  expect((await tree("open")).status).toBe(403);
});


const create = (spaceId: string, body: unknown) => pagePost(new Request("https://fixture.invalid/pages", {
  method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
}), { params: Promise.resolve({ spaceId }) });

it("rejects hidden-space creation, cross-space parent, foreign space, page-only grant and malformed title without writing", async () => {
  signedIn("editor");
  const db = fixture.db;
  const before = [await db.tenantDocumentationPage.count(), await db.tenantDocumentationPageDraft.count()];
  for (const [spaceId, body, status] of [
    ["restricted", { title: "Private" }, 404],
    ["restricted-empty", { title: "Private" }, 404],
    ["foreign", { title: "Foreign" }, 404],
    ["open", { title: "Child", parentId: "hidden" }, 404],
    ["shared", { title: "Child", parentId: "shared-page" }, 404],
    ["open", { title: 5 }, 400],
    ["open", { title: "x".repeat(121) }, 400],
    ["open", null, 400],
  ] as const) {
    const result = await create(spaceId, body);
    expect(result.status).toBe(status);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
  }
  expect([await db.tenantDocumentationPage.count(), await db.tenantDocumentationPageDraft.count()]).toEqual(before);
});

it("authorized root and child create one initial unpublished draft, duplicate slug suffix and archived parent denial", async () => {
  signedIn("editor");
  const root = await create("open", { title: "Handbook" });
  expect(root.status).toBe(200);
  const rootId = (await root.json()).page.id;
  const another = await create("open", { title: "Handbook" });
  expect(another.status).toBe(200);
  const anotherId = (await another.json()).page.id;
  const rootRow = await fixture.db.tenantDocumentationPage.findUniqueOrThrow({ where: { id: rootId }, include: { draft: true } });
  expect(rootRow).toMatchObject({ slug: "handbook", tenantId: "alpha", spaceId: "open", publishedVersionId: null, draft: { tenantId: "alpha", revision: BigInt(0) } });
  expect(await fixture.db.tenantDocumentationPage.findUniqueOrThrow({ where: { id: anotherId } })).toMatchObject({ slug: "handbook-2" });
  const child = await create("open", { title: "Child", parentId: rootId });
  expect(child.status).toBe(200);
  await fixture.db.tenantDocumentationPage.update({ where: { id: rootId }, data: { archivedAt: new Date() } });
  expect((await create("open", { title: "Late child", parentId: rootId })).status).toBe(404);
});
