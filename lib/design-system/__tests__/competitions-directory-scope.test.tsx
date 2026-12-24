import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CompetitionsPage from "@/app/(admin)/dashboard/competitions/page";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

const auth=vi.hoisted(()=>({
  gate:vi.fn(), tenant:vi.fn(), membership:vi.fn(), permissions:vi.fn(), deletion:vi.fn(), query:vi.fn(),
}));
vi.mock("@/lib/permissions/require-any-permission",()=>({requireAnyPermission:auth.gate}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:auth.tenant}));
vi.mock("@/lib/permissions/active-render-membership",()=>({getActiveRenderMembership:auth.membership}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:auth.permissions}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({
  createEffectivePermissionResolver:()=>({hasTenantDeletionAuthority:auth.deletion}),
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{}}));
vi.mock("@/lib/competitions/queries",()=>({getCompetitionDirectoryPage:auth.query}));
vi.mock("@/components/ui/page",()=>({PageShell:({children}:{children:ReactNode})=><main>{children}</main>}));
vi.mock("@/components/ui/patterns",()=>({ListPagePattern:({children}:{children:ReactNode})=><section>{children}</section>}));
vi.mock("@/components/admin/competitions/CompetitionsListWorkspace",()=>({
  default:({canManage,canDelete,canSync}: Record<string,boolean>)=>
    <div data-access={[canManage,canDelete,canSync].map(Number).join("")} />,
}));

describe("Competition directory permissions",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    auth.gate.mockResolvedValue({user:{id:"actor",permissionKeys:[P.COMPETITIONS_MANAGE,P.TENANTS_MANAGE]}});
    auth.tenant.mockResolvedValue({id:"club"});
    auth.membership.mockResolvedValue({id:"member"});
    auth.permissions.mockResolvedValue({tenant:[P.COMPETITIONS_VIEW],platform:[]});
    auth.deletion.mockResolvedValue(false);
    auth.query.mockResolvedValue({competitions:[],page:1,pageCount:1,pageSize:25,totalItems:0});
  });
  it("keeps stale role hints and caller tenant identifiers out of queries and visible actions",async()=>{
    const html=renderToStaticMarkup(await CompetitionsPage({searchParams:Promise.resolve({
      tenantId:"other",search:[" Cup ","Other"],page:"2",externalSeasonId:"99999999999",competitionType:"bogus",gender:"MIXED",
    })}));
    expect(auth.gate).toHaveBeenCalledWith([P.COMPETITIONS_VIEW,P.COMPETITIONS_MANAGE]);
    expect(auth.query).toHaveBeenCalledWith("club",expect.objectContaining({
      search:"Cup",externalSeasonId:undefined,competitionType:undefined,gender:"MIXED",
    }),2);
    expect(html).toContain('data-access="000"');
    expect(auth.deletion).not.toHaveBeenCalled();
  });
  it.each(["tenant","membership","permissions"])("fails closed when %s is unavailable",async key=>{
    if(key==="tenant") auth.tenant.mockResolvedValue(null);
    if(key==="membership") auth.membership.mockResolvedValue(null);
    if(key==="permissions") auth.permissions.mockResolvedValue({tenant:[],platform:[]});
    expect(renderToStaticMarkup(await CompetitionsPage({}))).not.toContain("data-access");
    expect(auth.query).not.toHaveBeenCalled();
    expect(auth.deletion).not.toHaveBeenCalled();
  });
  it("does not load rows after a rejected permission gate",async()=>{
    auth.gate.mockRejectedValue(new Error("denied"));
    await expect(CompetitionsPage({})).rejects.toThrow("denied");
    expect(auth.query).not.toHaveBeenCalled();
  });
  it.each([
    {sync:false,remove:false,expected:"100"},
    {sync:false,remove:true,expected:"110"},
    {sync:true,remove:false,expected:"101"},
    {sync:true,remove:true,expected:"111"},
  ])("gates permanent deletion and sync separately $expected",async({sync,remove,expected})=>{
    auth.permissions.mockResolvedValue({tenant:[P.COMPETITIONS_MANAGE],platform:sync?[P.TENANTS_MANAGE]:[]});
    auth.deletion.mockResolvedValue(remove);
    expect(renderToStaticMarkup(await CompetitionsPage({}))).toContain('data-access="'+expected+'"');
    expect(auth.deletion).toHaveBeenCalledWith({userId:"actor",tenantId:"club",permission:P.COMPETITIONS_DELETE});
  });
  it("uses the effective member without exposing self-only operations",async()=>{
    auth.gate.mockResolvedValue({user:{id:"actor",effectiveUserId:"trainer",isImpersonating:true}});
    auth.permissions.mockResolvedValue({tenant:[P.COMPETITIONS_MANAGE,P.TENANTS_MANAGE],platform:[]});
    expect(renderToStaticMarkup(await CompetitionsPage({}))).toContain('data-access="100"');
    expect(auth.membership).toHaveBeenCalledWith(expect.anything(),"trainer","club");
    expect(auth.permissions).toHaveBeenCalledWith("trainer","club");
    expect(auth.deletion).not.toHaveBeenCalled();
  });
});
