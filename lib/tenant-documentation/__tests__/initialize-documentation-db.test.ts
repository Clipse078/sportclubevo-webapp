import { beforeAll, afterAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEmptyWorkspaceResourceGraph } from "@/lib/workspace/access/resource-graph";
import type { TenantDocumentationActorContext } from "../authorization";
import { findExistingDefaultSpace, initializeDocumentation, listAccessiblePageTree, canInitializeExistingEmptySpace } from "../page-tree-service";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { if (!holder.db) throw new Error("Disposable DB unavailable"); return holder.db; } }));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const managerKeys = [PERMISSIONS.TENANT_DOCUMENTATION_EDIT, PERMISSIONS.TENANT_DOCUMENTATION_MANAGE, PERMISSIONS.TENANT_DOCUMENTATION_VIEW];
function actor(tenantId: string, permissionKeys: string[] = managerKeys): TenantDocumentationActorContext {
  return {
    identity: { tenantId, userId: `synthetic-${tenantId}`, personId: null },
    permissionKeys, graph: createEmptyWorkspaceResourceGraph(tenantId), isCanonicalTenantClubAdmin: false,
    membership: { tenantId, personId: null, orgUnitIds: new Set(), teamIds: new Set(), roleAssignments: [] },
  };
}
const tenantIds = ["alpha", "beta", "empty-restricted", "empty-existing", "archived"];
beforeAll(async () => {
  fixture = await accessDatabase(); holder.db = fixture.db;
  const db = fixture.db;
  await db.tenant.createMany({data: tenantIds.map(id => ({id,key:id,name:id}))});
  await db.user.createMany({data:tenantIds.map(tenantId => ({id:`synthetic-${tenantId}`,email:`${tenantId}@example.invalid`,firstName:"Synthetic",lastName:"User",passwordHash:"fixture-not-a-login",tenantId}))});
  for(const tenantId of ["empty-restricted", "empty-existing", "archived"]){
    await db.tenantDocumentationSpace.create({data:{id:`space-${tenantId}`,tenantId,slug:"vereinsleitung",title:"Existing"}});
  }
  // Synthetic fixture ACL, not a product operation or grant migration.
  await db.orgUnit.create({data:{id:"restricted-org",tenantId:"empty-restricted",name:"Restricted",key:"restricted",type:"DEPARTMENT"}});
  await db.tenantDocumentationAccessGrant.create({data:{tenantId:"empty-restricted",spaceId:"space-empty-restricted",resourceType:"SPACE",subjectType:"ORG_UNIT",orgUnitId:"restricted-org",accessLevel:"VIEW"}});
  await db.tenantDocumentationPage.create({data:{id:"old-page",tenantId:"archived",spaceId:"space-archived",title:"Old",slug:"old",archivedAt:new Date("2026-01-01")}});
},45_000);
afterAll(async () => { if(fixture) await fixture.close(); });

it("read-only lookup and tree do not create a default space, sample pages or grants",async()=>{
  expect(await findExistingDefaultSpace("alpha")).toBeNull();
  expect(await fixture.db.tenantDocumentationPage.count({where:{tenantId:"alpha"}})).toBe(0);
  expect(await fixture.db.tenantDocumentationAccessGrant.count({where:{tenantId:"alpha"}})).toBe(0);
});
it("explicitly creates a single tenant-scoped draft, no publication or grant",async()=>{
  const page = await initializeDocumentation(actor("alpha")," Vereinshandbuch ");
  expect(page).toMatchObject({tenantId:"alpha",title:"Vereinshandbuch",slug:"vereinshandbuch",publishedVersionId:null,parentId:null});
  expect(await fixture.db.tenantDocumentationPage.count({where:{tenantId:"alpha"}})).toBe(1);
  expect(await fixture.db.tenantDocumentationPageDraft.findUnique({where:{pageId:page.id}})).toMatchObject({tenantId:"alpha",updatedByUserId:"synthetic-alpha",revision:BigInt(0)});
  expect(await fixture.db.tenantDocumentationAccessGrant.count({where:{tenantId:"alpha"}})).toBe(0);
  expect(await fixture.db.tenantDocumentationPageVersion.count({where:{tenantId:"alpha"}})).toBe(0);
  expect((await listAccessiblePageTree(actor("alpha"),page.spaceId)).map(p=>p.id)).toEqual([page.id]);
  expect(await listAccessiblePageTree(actor("beta"),page.spaceId)).toEqual([]);
  await expect(initializeDocumentation(actor("alpha"),"Other")).rejects.toThrow("Already initialized");
  expect(await fixture.db.tenantDocumentationPage.count({where:{tenantId:"alpha"}})).toBe(1);
});
it("denies lacking either module right or invalid title and leaves another tenant empty",async()=>{
  await expect(initializeDocumentation(actor("beta",[PERMISSIONS.TENANT_DOCUMENTATION_EDIT]),"No")).rejects.toThrow("Forbidden");
  await expect(initializeDocumentation(actor("beta",[PERMISSIONS.TENANT_DOCUMENTATION_MANAGE]),"No")).rejects.toThrow("Forbidden");
  await expect(initializeDocumentation(actor("beta")," ")).rejects.toThrow("Invalid title");
  await expect(initializeDocumentation(actor("beta"),"a".repeat(121))).rejects.toThrow("Invalid title");
  expect(await findExistingDefaultSpace("beta")).toBeNull();
});
it("does not overwrite existing archived content or override an existing restricted space ACL",async()=>{
  expect(await canInitializeExistingEmptySpace(actor("alpha"),"space-empty-existing")).toBe(false);
  expect(await canInitializeExistingEmptySpace(actor("archived"),"space-archived")).toBe(false);
  expect(await canInitializeExistingEmptySpace(actor("empty-restricted"),"space-empty-restricted")).toBe(false);
  expect(await canInitializeExistingEmptySpace(actor("empty-existing"),"space-empty-existing")).toBe(true);
  await expect(initializeDocumentation(actor("archived"),"No")).rejects.toThrow("Already initialized");
  await expect(initializeDocumentation(actor("empty-restricted"),"No")).rejects.toThrow("Forbidden");
  expect(await fixture.db.tenantDocumentationPage.count({where:{tenantId:"empty-restricted"}})).toBe(0);
  expect(await fixture.db.tenantDocumentationAccessGrant.count({where:{tenantId:"empty-restricted"}})).toBe(1);
  expect(await fixture.db.tenantDocumentationPage.findUnique({where:{id:"old-page"}})).toMatchObject({title:"Old",archivedAt:new Date("2026-01-01")});
  const created=await initializeDocumentation(actor("empty-existing"),"New");
  expect(created.spaceId).toBe("space-empty-existing");
  expect(await fixture.db.tenantDocumentationSpace.count({where:{tenantId:"empty-existing"}})).toBe(1);
  expect(await fixture.db.tenantDocumentationAccessGrant.count({where:{tenantId:"empty-existing"}})).toBe(0);
});
