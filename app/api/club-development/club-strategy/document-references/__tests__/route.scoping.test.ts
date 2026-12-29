import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({access:vi.fn(),link:vi.fn(),unlink:vi.fn(),load:vi.fn(),membership:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{tenantMembership:{findFirst:mocks.membership}}}));
vi.mock("@/lib/permissions/require-strategic-api-context",()=>({requireStrategicApiContext:mocks.access}));
vi.mock("@/lib/club-development/club-strategy-service",()=>({
  linkClubStrategyDocument:mocks.link,unlinkClubStrategyDocument:mocks.unlink,
  loadClubStrategyAuthoring:mocks.load,upsertClubStrategyAuthoring:vi.fn(),
  searchClubStrategyDocumentCandidates:vi.fn(),listClubStrategyDocumentVersions:vi.fn(),
}));
import { POST,DELETE } from "../route";
import { GET as loadStrategy } from "../../route";
vi.mock("@/auth",()=>({auth:async()=>({user:{id:"actor-a",activeTenantId:"tenant-a",activeMembershipId:"member-a"}})}));
const membership={userId:"actor-a",tenantId:"tenant-a",membershipId:"member-a"};
const actor={tenantId:"tenant-a",userId:"actor-a",permissionKeys:["workspace.view","targets.manage"]};
const url="http://localhost/api/club-development/club-strategy";
function post(body:unknown){return POST(new NextRequest(url+"/document-references",{method:"POST",body:JSON.stringify(body)}))}
describe("strategy document selection",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocks.membership.mockResolvedValue({id:"member-a"});
    mocks.access.mockResolvedValue({ok:true,context:{actor,actorUserId:"actor-a",tenantId:"tenant-a"}});
  });
  it("requires explicit strategy and exact version, never silently defaults to the clubwide row",async()=>{
    expect((await post({documentId:"doc",kind:"SUPPORTING",workspaceDocumentVersionId:"v1"})).status).toBe(400);
    expect((await post({clubStrategyId:"strategy-2",documentId:"doc",kind:"SUPPORTING"})).status).toBe(400);
    expect(mocks.link).not.toHaveBeenCalled();
    expect((await post({clubStrategyId:"strategy-2",documentId:"doc",kind:"SUPPORTING",workspaceDocumentVersionId:"v2"})).status).toBe(200);
    expect(mocks.link).toHaveBeenCalledWith(actor,"actor-a",{clubStrategyId:"strategy-2",documentId:"doc",kind:"SUPPORTING",workspaceDocumentVersionId:"v2"},membership);
  });
  it("denies links when the actor loses Workspace access",async()=>{
    mocks.access.mockResolvedValueOnce({ok:true,context:{actor:{...actor,permissionKeys:["targets.manage"]},actorUserId:"actor-a",tenantId:"tenant-a"}});
    expect((await post({clubStrategyId:"strategy-2",documentId:"doc",kind:"SUPPORTING",workspaceDocumentVersionId:"v2"})).status).toBe(403);
    expect(mocks.link).not.toHaveBeenCalled();
  });
  it("denies a revoked exact membership before writing",async()=>{
    mocks.membership.mockResolvedValue(null);
    expect((await post({clubStrategyId:"strategy-2",documentId:"doc",kind:"SUPPORTING",workspaceDocumentVersionId:"v2"})).status).toBe(403);
    expect(mocks.link).not.toHaveBeenCalled();
    expect(mocks.membership).toHaveBeenCalledWith({where:{id:"member-a",userId:"actor-a",tenantId:"tenant-a",isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"}},select:{id:true}});
  });
  it("scopes unlink to this parent and blocks denied actors",async()=>{
    const req=(q:string)=>new NextRequest(url+"/document-references?"+q,{method:"DELETE"});
    expect((await DELETE(req("referenceId=ref"))).status).toBe(400);
    expect((await DELETE(req("referenceId=ref&clubStrategyId=strategy-2"))).status).toBe(200);
    expect(mocks.unlink).toHaveBeenCalledWith(actor,"actor-a","ref","strategy-2",membership);
    mocks.access.mockResolvedValueOnce({ok:false,response:NextResponse.json({error:"Forbidden"},{status:403})});
    expect((await DELETE(req("referenceId=ref&clubStrategyId=strategy-2"))).status).toBe(403);
    expect(mocks.unlink).toHaveBeenCalledTimes(1);
  });
  it("retrieves the selected strategy, never an unrelated row",async()=>{
    mocks.load.mockResolvedValueOnce({id:"strategy-2",documentReferences:[]});
    expect((await loadStrategy(new NextRequest(url+"?clubStrategyId=strategy-2"))).status).toBe(200);
    expect(mocks.load).toHaveBeenCalledWith(actor,"actor-a","strategy-2");
    mocks.load.mockResolvedValueOnce({id:null,documentReferences:[]});
    expect((await loadStrategy(new NextRequest(url+"?clubStrategyId=foreign"))).status).toBe(404);
  });
});
