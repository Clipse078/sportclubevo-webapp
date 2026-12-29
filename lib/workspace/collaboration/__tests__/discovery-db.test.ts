import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createWorkspaceActorContext } from "@/lib/workspace/access/workspace-authorization";
import { listWorkspaceFavorites } from "../favorites-service";
import { listWorkspaceRecent } from "../recent-service";
import { collaborationDisplays, collaborationReadScope } from "../enrich-collaboration-list-item";

const f = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return f.db; } }));
const tenantId = "collab-fixture-a", foreign = "collab-fixture-b", userId = "collab-fixture-user", other = "collab-fixture-other", personId = "collab-fixture-person";
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const actor = () => createWorkspaceActorContext({ tenantId, userId, personId, permissionKeys: [PERMISSIONS.WORKSPACE_VIEW], isCanonicalTenantClubAdmin: false });

beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  f.db = fixture.db;
  const db = fixture.db;
  await db.tenant.createMany({ data: [tenantId, foreign].map(id => ({ id, key: id, name: "Synthetic " + id })) });
  await db.user.createMany({ data: [userId, other].map(id => ({ id, firstName: "Synthetic", lastName: "Account", email: id + "@example.invalid", passwordHash: "fixture" })) });
  await db.tenantMembership.createMany({ data: [{ tenantId, userId }, { tenantId, userId: other }, { tenantId: foreign, userId }] });
  await db.person.create({ data: { id: personId, tenantId, userId, firstName: "Synthetic", lastName: "Person" } });
  await db.workspaceFolder.createMany({ data: [
    { id: "cf-readable", tenantId, name: "Readable parent", accessInheritanceMode: "EXPLICIT" },
    { id: "cf-private", tenantId, name: "Private parent", accessInheritanceMode: "EXPLICIT" },
    { id: "cf-foreign", tenantId: foreign, name: "Foreign parent", accessInheritanceMode: "EXPLICIT" },
  ] });
  await db.workspaceAccessGrant.create({ data: {
    tenantId, folderId: "cf-readable", resourceType: "FOLDER", subjectType: "PERSON",
    personId, accessLevel: "VIEW",
  } });
  await db.workspaceDocument.createMany({ data: [
    { id: "cd-readable", tenantId, name: "Readable file", folderId: "cf-readable" },
    { id: "cd-readable2", tenantId, name: "Readable file 2", folderId: "cf-readable" },
    { id: "cd-foreign", tenantId: foreign, name: "Foreign file", folderId: "cf-foreign" },
    ...Array.from({ length: 105 }, (_, i) => ({ id: "cd-private-" + i, tenantId, name: "Private file " + i, folderId: "cf-private" })),
  ] });
  const old = new Date("2026-12-28T08:00:00Z"), newer = new Date("2026-12-29T08:00:00Z");
  await db.workspaceFavorite.createMany({ data: [
    { tenantId, userId, resourceType: "FOLDER", folderId: "cf-readable", createdAt: old },
    { tenantId, userId, resourceType: "DOCUMENT", documentId: "cd-readable", createdAt: old },
    { tenantId, userId, resourceType: "DOCUMENT", documentId: "cd-foreign", createdAt: newer },
    { tenantId, userId: other, resourceType: "DOCUMENT", documentId: "cd-readable2", createdAt: newer },
    ...Array.from({ length: 105 }, (_, i) => ({ tenantId, userId, resourceType: "DOCUMENT" as const, documentId: "cd-private-" + i, createdAt: newer })),
  ] });
  await db.workspaceRecentAccess.createMany({ data: [
    { tenantId, userId, resourceType: "FOLDER", folderId: "cf-readable", accessedAt: old },
    { tenantId, userId, resourceType: "DOCUMENT", documentId: "cd-readable", accessedAt: old, versionId: "unproven-version" },
    { tenantId, userId, resourceType: "DOCUMENT", documentId: "cd-readable", accessedAt: newer },
    { tenantId, userId, resourceType: "DOCUMENT", documentId: "cd-foreign", accessedAt: newer },
    { tenantId, userId: other, resourceType: "DOCUMENT", documentId: "cd-readable2", accessedAt: newer },
    ...Array.from({ length: 50 }, (_, i) => ({ tenantId, userId, resourceType: "DOCUMENT" as const, documentId: "cd-private-" + i, accessedAt: newer })),
  ] });
}, 90000);
afterAll(async () => { await fixture?.close(); f.db = null; });

it("filters tenant, user and ACL before favorite limit; one bounded parent lookup, no per-row metadata fetches", async () => {
  const context = await actor();
  const db = fixture.db;
  const parentRead = vi.spyOn(db.workspaceFolder, "findMany");
  const rowRead = vi.spyOn(db.workspaceDocument, "findFirst");
  try {
    const items = await listWorkspaceFavorites({ tenantId, userId, actor: context });
    expect(items).toHaveLength(2);
    expect(items).toEqual(expect.arrayContaining([
      expect.objectContaining({ resourceId: "cf-readable", parentFolderName: null }),
      expect.objectContaining({ resourceId: "cd-readable", parentFolderName: "Readable parent" }),
    ]));
    expect(JSON.stringify(items)).not.toMatch(/Private|Foreign|file 2/);
    expect(parentRead).toHaveBeenCalledTimes(1);
    expect(rowRead).not.toHaveBeenCalled();
  } finally { parentRead.mockRestore(); rowRead.mockRestore(); }
});
it("lists newest authorized unique resources despite 50 newer blocked records, no unproven version id", async () => {
  const items = await listWorkspaceRecent({ tenantId, userId, actor: await actor() });
  expect(items.map(item => item.resourceId)).toEqual(["cd-readable", "cf-readable"]);
  expect(items[0]).toMatchObject({ versionId: null, parentFolderName: "Readable parent", accessedAt: "2026-12-29T08:00:00.000Z" });
  expect(JSON.stringify(items)).not.toMatch(/Private|Foreign|unproven|file 2/);
});
it("independently excludes a parent label absent from the readable folder set, even for an authorized document row", async () => {
  const scope = collaborationReadScope({ tenantId, userId, actor: await actor() })!;
  const result = await collaborationDisplays([{
    resourceType: "DOCUMENT", folderId: null, documentId: "cd-readable", folder: null,
    document: { id: "cd-readable", tenantId, status: "ACTIVE", archivedAt: null, trashedAt: null, name: "Readable file", folderId: "cf-private" },
  }], scope);
  expect(result[0]?.display).toMatchObject({ resourceId: "cd-readable", parentFolderName: null });
});
it("new actor after grant revocation sees neither former favorites nor recent rows; mismatched actor fails closed", async () => {
  const context = await actor();
  expect(await listWorkspaceFavorites({ tenantId, userId: other, actor: context })).toEqual([]);
  await fixture.db.workspaceAccessGrant.deleteMany({ where: { tenantId, folderId: "cf-readable" } });
  const current = await actor();
  expect(await listWorkspaceFavorites({ tenantId, userId, actor: current })).toEqual([]);
  expect(await listWorkspaceRecent({ tenantId, userId, actor: current })).toEqual([]);
});
