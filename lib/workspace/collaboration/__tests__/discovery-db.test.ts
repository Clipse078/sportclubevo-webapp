import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createWorkspaceActorContext } from "@/lib/workspace/access/workspace-authorization";
import { listWorkspaceFavorites } from "../favorites-service";
import { listWorkspaceRecent } from "../recent-service";
import { parseWorkspaceSearch, searchWorkspace } from "../../search-workspace";
import { buildWorkspaceReadWhere } from "../../access/query-predicate";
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
it("searches authorized active files and folders across the tenant, including filename, without private matches occupying the cap", async () => {
  const db=fixture.db;
  await db.workspaceFolder.createMany({data:[
    {id:"search-child",tenantId,parentId:"cf-readable",name:"Übersicht 2027"},
    {id:"search-trash",tenantId,parentId:"cf-readable",name:"Übersicht trash",trashedAt:new Date()},
  ]});
  await db.workspaceDocument.createMany({data:[
    {id:"search-doc",tenantId,folderId:"search-child",name:"Protocol"},
    {id:"search-trash-doc",tenantId,folderId:"search-trash",name:"Übersicht hidden"},
    {id:"search-closed-child",tenantId,folderId:"cf-private",name:"Übersicht closed child",accessInheritanceMode:"EXPLICIT"},
    {id:"search-person-grant",tenantId,folderId:null,name:"Übersicht individually granted",accessInheritanceMode:"EXPLICIT"},
  ]});
  const version=await db.workspaceDocumentVersion.create({data:{tenantId,documentId:"search-doc",versionNumber:1,filename:"Übersicht 2027.pdf",mimeType:"application/pdf",sizeBytes:10,storageKey:"fixture"}});
  await db.workspaceDocument.update({where:{id:"search-doc"},data:{currentVersionId:version.id}});
  await db.workspaceAccessGrant.create({data:{tenantId,documentId:"search-person-grant",resourceType:"DOCUMENT",subjectType:"PERSON",personId,accessLevel:"VIEW"}});
  await db.workspaceAccessGrant.create({data:{tenantId,documentId:"search-closed-child",resourceType:"DOCUMENT",subjectType:"PERSON",personId,accessLevel:"VIEW"}});
  try{
    const scope=await buildWorkspaceReadWhere(await actor());
    const res=await searchWorkspace(parseWorkspaceSearch({q:"ubersicht 2027"}),tenantId,scope);
    expect(res.rows.map(row=>row.id).sort()).toEqual(["search-child","search-doc"]);
    expect(res.rows.find(row=>row.id==="search-doc")?.parentName).toBe("Übersicht 2027");
    const pdf=await searchWorkspace(parseWorkspaceSearch({q:"ubersicht",type:"pdf"}),tenantId,scope);
    expect(pdf.rows.map(row=>row.id)).toEqual(["search-doc"]);
    const all=await searchWorkspace(parseWorkspaceSearch({q:"ubersicht"}),tenantId,scope);
    expect(all.rows.map(row=>row.id).sort()).toEqual(["search-child","search-doc","search-person-grant"]);
    expect(all.rows.find(row=>row.id==="search-person-grant")?.parentName).toBeNull();
    expect(JSON.stringify(all)).not.toMatch(/Private parent|trash|storageKey/);
    expect((await searchWorkspace(parseWorkspaceSearch({q:"private"}),tenantId,scope)).rows).toEqual([]);
    expect((await searchWorkspace(parseWorkspaceSearch({q:"Foreign"}),tenantId,scope)).rows).toEqual([]);
    expect((await searchWorkspace(parseWorkspaceSearch({q:"ubersicht"}),foreign,scope)).rows).toEqual([]);
    await db.workspaceDocument.createMany({data:Array.from({length:55},(_,i)=>({id:"search-limit-"+i,tenantId,folderId:"search-child",name:"Cap "+i}))});
    const cap=await searchWorkspace(parseWorkspaceSearch({q:"cap"}),tenantId,await buildWorkspaceReadWhere(await actor()));
    expect(cap.rows).toHaveLength(50);expect(cap.truncated).toBe(true);
  }finally{
    await db.workspaceDocument.deleteMany({where:{tenantId,id:{startsWith:"search-"}}});
    await db.workspaceFolder.deleteMany({where:{tenantId,id:{startsWith:"search-"}}});
  }
});
it("new actor after grant revocation sees neither former favorites nor recent rows; mismatched actor fails closed", async () => {
  const context = await actor();
  expect(await listWorkspaceFavorites({ tenantId, userId: other, actor: context })).toEqual([]);
  await fixture.db.workspaceAccessGrant.deleteMany({ where: { tenantId, folderId: "cf-readable" } });
  const current = await actor();
  expect(await listWorkspaceFavorites({ tenantId, userId, actor: current })).toEqual([]);
  expect(await listWorkspaceRecent({ tenantId, userId, actor: current })).toEqual([]);
});
