import { beforeEach, expect, it, vi } from "vitest";
import { createDocumentationPage } from "../page-tree-service";
import type { TenantDocumentationActorContext } from "../authorization";

const db = vi.hoisted(() => ({
  tenantDocumentationSpace: {findFirst:vi.fn()},
  tenantDocumentationAccessGrant: {findMany:vi.fn()},
  tenantDocumentationPage: {findFirst:vi.fn(),aggregate:vi.fn()},
  $transaction:vi.fn(),
}));
vi.mock("@/lib/db/prisma",()=>({prisma:db}));
beforeEach(()=>{vi.resetAllMocks();db.tenantDocumentationSpace.findFirst.mockResolvedValue({id:"space"});});
it("rejects root creation in a restricted space before any write, despite module edit permission", async()=>{
  db.tenantDocumentationAccessGrant.findMany.mockResolvedValue([{resourceType:"SPACE",tenantId:"t",spaceId:"space",subjectType:"ORG_UNIT",orgUnitId:"other",accessLevel:"EDIT"}]);
  const actor={identity:{tenantId:"t",userId:"u",personId:"p"},membership:{tenantId:"t",personId:"p",orgUnitIds:new Set(["own"]),teamIds:new Set(),roleAssignments:[]},permissionKeys:["tenant_documentation.view","tenant_documentation.edit"]} as unknown as TenantDocumentationActorContext;
  await expect(createDocumentationPage({actor,actorUserId:"u",spaceId:"space",parentId:null,title:"Not permitted",slug:"not-permitted",templateId:"meeting"})).rejects.toThrow("Forbidden");
  expect(db.tenantDocumentationAccessGrant.findMany).toHaveBeenCalledWith({where:{tenantId:"t",resourceType:"SPACE",spaceId:"space"}});
  expect(db.tenantDocumentationPage.findFirst).not.toHaveBeenCalled();
  expect(db.$transaction).not.toHaveBeenCalled();
});
