import { beforeEach, expect, it, vi } from "vitest";
import { canViewTeamMaterial } from "./team-material-access";
const mocks=vi.hoisted(()=>({resolve:vi.fn(),workspace:vi.fn(),authority:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:{}}));
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:mocks.resolve}));
vi.mock("@/lib/permissions/vereinsleitung-workspace-access",()=>({userHasVereinsleitungWorkspaceAccess:mocks.workspace}));
vi.mock("./mutation-authority",()=>({currentOperationAuthority:mocks.authority}));
const allowed={kind:"granted",session:{user:{id:"viewer"}}};
beforeEach(()=>{mocks.resolve.mockReset().mockResolvedValue(allowed);mocks.workspace.mockReset().mockResolvedValue(true);mocks.authority.mockReset().mockResolvedValue(true)});
it("requires all existing own-account Material and inherited team rights",async()=>{
  expect(await canViewTeamMaterial("tenant","viewer")).toBe(true);
  expect(mocks.authority).toHaveBeenCalledWith({},"tenant","viewer",{material:true,teams:true});
  mocks.authority.mockResolvedValueOnce(false);
  expect(await canViewTeamMaterial("tenant","viewer")).toBe(false);
});
it.each([{id:"other"},{id:"viewer",isImpersonating:true},{id:"viewer",actorUserId:"other"},{id:"viewer",effectiveUserId:"other"}])("hides impersonated or mismatched account %j",async user=>{
  mocks.resolve.mockResolvedValueOnce({kind:"granted",session:{user}});
  expect(await canViewTeamMaterial("tenant","viewer")).toBe(false);
  expect(mocks.authority).not.toHaveBeenCalled();
});
it("does not substitute an ordinary team reader for material manager",async()=>{
  mocks.resolve.mockResolvedValueOnce({kind:"forbidden"});
  expect(await canViewTeamMaterial("tenant","viewer")).toBe(false);
  mocks.resolve.mockResolvedValueOnce(allowed).mockResolvedValueOnce({kind:"forbidden"});
  expect(await canViewTeamMaterial("tenant","viewer")).toBe(false);
  expect(mocks.authority).not.toHaveBeenCalled();
});
