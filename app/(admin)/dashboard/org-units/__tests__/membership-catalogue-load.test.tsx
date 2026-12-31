// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import OrgUnitsPage from "../page";
const m = vi.hoisted(() => ({
  require:vi.fn(), tenant:vi.fn(), session:vi.fn(), rights:vi.fn(), list:vi.fn(), usage:vi.fn(),
  manage:vi.fn(), unrelated:new Set<string>(),
}));
vi.mock("@/lib/permissions/require-any-permission",()=>({requireAnyPermission:m.require}));
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:m.manage}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:m.tenant}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:m.session}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordPermissions:m.rights}));
vi.mock("@/lib/people/membership-category-reader",()=>({listMembershipCategories:m.list,listMembershipCategoryUsage:m.usage}));
vi.mock("@/lib/people/membership-category-service",()=>{m.unrelated.add("category-mutations");return {};});
vi.mock("@/lib/db/prisma",()=>({prisma:{}}));
vi.mock("@/lib/server/request-cache",()=>({getTenantClubCrestUrlCached:vi.fn()}));
vi.mock("@/components/ui/page",()=>({PageShell:({children}:{children:React.ReactNode})=><main>{children}</main>}));
vi.mock("@/components/ui/patterns",()=>({ListPagePattern:({children}:{children:React.ReactNode})=><section>{children}</section>}));
vi.mock("@/components/admin/persons/MembershipCategoryManager",()=>({default:({canManage}:{canManage:boolean})=><div>{canManage?"Manager":"Reader"}</div>}));
vi.mock("@/lib/org/OrganisationRosterView",()=>{m.unrelated.add("roster");return {};});
vi.mock("@/components/admin/org/OrgUnitBuilderWorkspace",()=>{m.unrelated.add("builder");return {};});
vi.mock("@/lib/org/audience-preview",()=>{m.unrelated.add("preview");return {};});
vi.mock("@/lib/org/website-review",()=>{m.unrelated.add("website");return {};});
vi.mock("@/lib/org/season-source",()=>{m.unrelated.add("season");return {};});
const tenant={id:"tenant-a",key:"club-a"};
const actor={id:"actor",activeTenantId:tenant.id};
beforeEach(()=>{
  vi.clearAllMocks();
  m.require.mockResolvedValue(undefined);
  m.tenant.mockResolvedValue(tenant);
  m.session.mockResolvedValue({user:actor});
  m.rights.mockResolvedValue({tenant:[PERMISSIONS.USERS_MANAGE_MEMBERSHIPS,PERMISSIONS.ORG_MANAGE,PERMISSIONS.PEOPLE_MANAGE]});
  m.list.mockResolvedValue([]);
  m.usage.mockResolvedValue({});
});
const mount=async()=>render(await OrgUnitsPage({searchParams:Promise.resolve({view:"mitgliedschaftstypen"})}));
it("loads only the authorized catalogue and live tenant rights, not unrelated organisational workspaces",async()=>{
  await mount();
  expect(screen.getByText("Manager")).toBeVisible();
  expect(m.require).toHaveBeenCalledWith([PERMISSIONS.ORG_VIEW,PERMISSIONS.ORG_MANAGE]);
  expect(m.rights).toHaveBeenCalledWith(expect.anything(),{tenantId:tenant.id,tenantKey:tenant.key,userId:actor.id});
  expect(m.list).toHaveBeenCalledWith(tenant.id);
  expect(m.usage).toHaveBeenCalledWith(tenant.id);
  expect(m.manage).not.toHaveBeenCalled();
  expect(m.unrelated.size).toBe(0);
});
it("does not disclose catalogue data when the route authorization rejects",async()=>{
  m.require.mockRejectedValueOnce(new Error("denied"));
  await expect(OrgUnitsPage({searchParams:Promise.resolve({view:"mitgliedschaftstypen"})})).rejects.toThrow("denied");
  expect(m.list).not.toHaveBeenCalled();
  expect(m.tenant).not.toHaveBeenCalled();
});
it("keeps impersonated or incomplete rights read-only without querying usage",async()=>{
  m.session.mockResolvedValueOnce({user:{...actor,isImpersonating:true}});
  await mount();
  expect(screen.getByText("Reader")).toBeVisible();
  expect(m.rights).not.toHaveBeenCalled();
  expect(m.usage).not.toHaveBeenCalled();
});

it("starts the allowed catalogue while fresh rights are pending, but never starts private usage early",async()=>{
  let finish!: (value:{tenant:string[]})=>void;
  m.rights.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const pending=OrgUnitsPage({searchParams:Promise.resolve({view:"mitgliedschaftstypen"})});
  await vi.waitFor(()=>expect(m.list).toHaveBeenCalledWith(tenant.id));
  expect(m.rights).toHaveBeenCalledTimes(1);
  expect(m.usage).not.toHaveBeenCalled();
  finish({tenant:[PERMISSIONS.USERS_MANAGE_MEMBERSHIPS,PERMISSIONS.ORG_MANAGE,PERMISSIONS.PEOPLE_MANAGE]});
  render(await pending);
  expect(screen.getByText("Manager")).toBeVisible();
  expect(m.usage).toHaveBeenCalledWith(tenant.id);
  expect(m.unrelated.has("category-mutations")).toBe(false);
});
it("does not start usage when fresh access fails even after catalogue read starts",async()=>{
  m.rights.mockRejectedValueOnce(new Error("rights unavailable"));
  await expect(OrgUnitsPage({searchParams:Promise.resolve({view:"mitgliedschaftstypen"})})).rejects.toThrow("rights unavailable");
  expect(m.usage).not.toHaveBeenCalled();
});
