import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { GET, POST, DELETE } from "../route";

const mocks = vi.hoisted(() => ({
  user: vi.fn(), membership: vi.fn(), context: vi.fn(), link: vi.fn(), unlink: vi.fn(), search: vi.fn(), versions: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mocks.user }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { tenantMembership: { findFirst: mocks.membership } } }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: mocks.context }));
vi.mock("@/lib/club-development/club-strategy-service", () => ({
  linkClubStrategyDocument: mocks.link, unlinkClubStrategyDocument: mocks.unlink,
  searchClubStrategyDocumentCandidates: mocks.search, listClubStrategyDocumentVersions: mocks.versions,
}));

const session = { id:"user", activeTenantId:"club", activeMembershipId:"member" };
function grant(permissionKeys: string[]) {
  mocks.context.mockResolvedValue({ok:true,context:{
    actor:{userId:"user",tenantId:"club",permissionKeys},actorUserId:"user",tenantId:"club",
  }});
}
const endpoint = "https://example.invalid/documents";
const link = () => POST(new NextRequest(endpoint, {method:"POST",body:JSON.stringify({
  clubStrategyId:"strategy",documentId:"doc",workspaceDocumentVersionId:"version",kind:"SUPPORTING",
})}));
const unlink = () => DELETE(new NextRequest(endpoint+"?clubStrategyId=strategy&referenceId=ref",{method:"DELETE"}));

describe("CR003 strategy document session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grant([P.TARGETS_MANAGE,P.WORKSPACE_VIEW]);
    mocks.user.mockResolvedValue({user:session});
    mocks.membership.mockResolvedValue({ id: "member" });
    mocks.search.mockResolvedValue([]);
    mocks.versions.mockResolvedValue([]);
  });

  it("rechecks Workspace permission after revocation", async () => {
    const request = () => GET(new NextRequest(endpoint+"?mode=search&q=doc"));
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    grant([P.TARGETS_MANAGE]);
    expect((await request()).status).toBe(403);
    expect((await GET(new NextRequest(endpoint+"?mode=versions&documentId=doc"))).status).toBe(403);
    expect((await link()).status).toBe(403);
    expect((await unlink()).status).toBe(403);
    expect(mocks.search).toHaveBeenCalledTimes(1);
    for (const fn of [mocks.versions,mocks.link,mocks.unlink]) expect(fn).not.toHaveBeenCalled();
  });

  it.each([{id:"other"},{activeTenantId:"other"},{isImpersonating:true},
    {actorUserId:"other"},{effectiveUserId:"other"}])("rejects changed identity %j", async mismatch => {
    mocks.user.mockResolvedValue({user:{...session,...mismatch}});
    expect((await link()).status).toBe(403);
    expect((await unlink()).status).toBe(403);
    expect(mocks.link).not.toHaveBeenCalled();
    expect(mocks.unlink).not.toHaveBeenCalled();
  });

  it("rejects a stale membership ID across picker and mutations", async () => {
    mocks.membership.mockResolvedValue(null);
    for (const response of [
      await GET(new NextRequest(endpoint+"?mode=search&q=doc")),
      await GET(new NextRequest(endpoint+"?mode=versions&documentId=doc")),
      await link(), await unlink(),
    ]) {
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    for (const fn of [mocks.search,mocks.versions,mocks.link,mocks.unlink]) expect(fn).not.toHaveBeenCalled();
  });

  it("withholds results if membership was revoked during search", async () => {
    mocks.membership.mockResolvedValueOnce({ id: "member" }).mockResolvedValue(null);
    mocks.search.mockResolvedValue([{ id: "private-doc", title: "Private fixture" }]);
    const response = await GET(new NextRequest(endpoint+"?mode=search&q=doc"));
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("Private fixture");
    expect(mocks.membership).toHaveBeenCalledWith({
      where: { id: "member", userId: "user", tenantId: "club", isActive: true, user: { isActive: true }, tenant: { status: "ACTIVE" } },
      select: { id: true },
    });
  });

  it("does not expose the editor's picker to read-only strategy roles", async () => {
    grant([P.TARGETS_VIEW, P.WORKSPACE_VIEW]);
    expect((await GET(new NextRequest(endpoint+"?mode=search&q=doc"))).status).toBe(403);
    expect(mocks.search).not.toHaveBeenCalled();
  });

  it.each([P.WORKSPACE_VIEW,P.WORKSPACE_MANAGE])("keeps existing linking for %s", async permission => {
    grant([P.TARGETS_MANAGE,permission]);
    expect((await link()).status).toBe(200);
    expect((await unlink()).status).toBe(200);
    expect(mocks.link).toHaveBeenCalledOnce();
    expect(mocks.unlink).toHaveBeenCalledOnce();
  });
});
