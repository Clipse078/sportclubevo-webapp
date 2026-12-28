import { beforeEach, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
const mocks = vi.hoisted(() => ({access:vi.fn(),initialize:vi.fn(),redirect:vi.fn((path:string)=>{throw Error(path);})}));
vi.mock("@/lib/tenant-documentation/tenant-documentation-api-actor",()=>({requireTenantDocumentationApiActor:mocks.access}));
vi.mock("@/lib/tenant-documentation/page-tree-service",()=>({initializeDocumentation:mocks.initialize}));
vi.mock("next/navigation",()=>({redirect:mocks.redirect}));
import {createInitialDocumentationPageAction} from "../actions";
const keys=[PERMISSIONS.TENANT_DOCUMENTATION_MANAGE,PERMISSIONS.TENANT_DOCUMENTATION_EDIT,PERMISSIONS.TENANT_DOCUMENTATION_VIEW];
const actor={identity:{tenantId:"synthetic",userId:"synthetic-user"}};
function grant(permissionKeys:string[]=keys,actual="synthetic-user"){mocks.access.mockResolvedValue({ok:true,permissionKeys,actor,actorUserId:"synthetic-user",session:{user:{id:actual}}});}
function form(title:string){const d=new FormData(); d.set("title",title);return d;}
beforeEach(()=>{vi.clearAllMocks();grant();mocks.initialize.mockResolvedValue({id:"page-draft"});});
it("creates an explicitly named draft and enters authoring with exact fresh authority",async()=>{
  await expect(createInitialDocumentationPageAction(null,form("Handbuch"))).rejects.toThrow("/dashboard/dokumentation/p/page-draft?edit=1");
  expect(mocks.access).toHaveBeenCalledWith(PERMISSIONS.TENANT_DOCUMENTATION_MANAGE);
  expect(mocks.initialize).toHaveBeenCalledWith(actor,"Handbuch");
});
it("does not initialize on denial, incomplete permission or impersonation",async()=>{
  mocks.access.mockResolvedValueOnce({ok:false});expect(await createInitialDocumentationPageAction(null,form("X"))).toContain("Keine Berechtigung");
  grant(keys.slice(0,2));expect(await createInitialDocumentationPageAction(null,form("X"))).toContain("Keine Berechtigung");
  grant(keys,"other");expect(await createInitialDocumentationPageAction(null,form("X"))).toContain("Keine Berechtigung");
  expect(mocks.initialize).not.toHaveBeenCalled();expect(mocks.redirect).not.toHaveBeenCalled();
});
it("preserves validation and gives a generic retry message without exposing internal errors",async()=>{
  expect(await createInitialDocumentationPageAction(null,form(" "))).toContain("Seitentitel");
  expect(mocks.initialize).not.toHaveBeenCalled();
  mocks.initialize.mockRejectedValueOnce(new Error("internal detail"));
  const result=await createInitialDocumentationPageAction(null,form("X"));
  expect(result).toContain("nicht eingerichtet");expect(result).not.toContain("internal detail");expect(mocks.redirect).not.toHaveBeenCalled();
});
