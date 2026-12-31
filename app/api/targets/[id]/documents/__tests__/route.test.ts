import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { GET, POST, DELETE } from "../route";

const mock = vi.hoisted(() => ({
  auth: vi.fn(), membership: vi.fn(), strategic: vi.fn(), goal: vi.fn(), editable: vi.fn(), scope: vi.fn(), list: vi.fn(), search: vi.fn(),
  findVersion: vi.fn(), link: vi.fn(), unlink: vi.fn(), download: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mock.auth }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { tenantMembership: { findFirst: mock.membership } } }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: mock.strategic }));
vi.mock("@/lib/visibility/visibility-guards", () => ({ requireTargetAccess: mock.goal }));
vi.mock("@/lib/targets/target-document-references", () => ({
  canLinkTargetDocuments: mock.editable, createTargetDocumentScope: mock.scope, listTargetDocuments: mock.list,
  searchTargetDocumentOptions: mock.search, findTargetDownloadVersion: mock.findVersion,
  linkTargetDocumentVersion: mock.link, unlinkTargetDocumentReference: mock.unlink,
}));
vi.mock("@/lib/workspace/document-download-service", () => ({
  downloadWorkspaceDocument: mock.download,
  WorkspaceDocumentDownloadServiceError: class extends Error {},
}));
import { WorkspaceDocumentDownloadServiceError } from "@/lib/workspace/document-download-service";

const context = {
  tenantId: "club-a", actorUserId: "operator",
  actor: { userId: "operator", tenantId: "club-a", permissionKeys: [PERMISSIONS.TARGETS_MANAGE, PERMISSIONS.WORKSPACE_VIEW] },
};
const scope = { tenantId: "club-a", actorUserId: "operator", documentWhere: {} };
const page = { params: Promise.resolve({ id: "goal-a" }) };
const request = (suffix = "") => new Request("http://localhost/api/targets/goal-a/documents" + suffix);
const write = (body: unknown, type = "application/json") => new Request(request(), {
  method: "POST", headers: { "Content-Type": type }, body: JSON.stringify(body),
});

describe("private goal document routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mock.auth.mockResolvedValue({ user: { id: "operator", activeTenantId: "club-a", activeMembershipId: "member-a" } });
    mock.membership.mockResolvedValue({ id: "member-a" });
    mock.strategic.mockResolvedValue({ ok: true, context });
    mock.goal.mockResolvedValue({ ok: true, entity: {} });
    mock.editable.mockResolvedValue(true);
    mock.scope.mockResolvedValue(scope);
    mock.list.mockResolvedValue({ items: [], more: false });
  });

  it("loads only the authorised goal's bounded page and returns private cache headers", async () => {
    const response = await GET(request("?offset=20"), page);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mock.strategic).toHaveBeenCalledWith([PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE]);
    expect(mock.goal).toHaveBeenCalledWith({ actor: context.actor, id: "goal-a", access: "read" });
    expect(mock.list).toHaveBeenCalledWith(scope, "goal-a", 20);
  });

  it("does not inspect Workspace when the strategic session, workspace right or goal is denied", async () => {
    mock.strategic.mockResolvedValueOnce({ ok: false, response: new Response("Unauthenticated", { status: 401 }) });
    const unauthenticated = await GET(request(), page);
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("cache-control")).toBe("private, no-store");
    mock.strategic.mockResolvedValueOnce({ ok: true, context: { ...context, actor: { permissionKeys: [] } } });
    expect((await GET(request(), page)).status).toBe(403);
    expect(mock.goal).not.toHaveBeenCalled();
    mock.goal.mockResolvedValueOnce({ ok: false, response: new Response("Unavailable", { status: 404 }) });
    expect((await GET(request("?reference=ref-a"), page)).status).toBe(404);
    expect(mock.scope).not.toHaveBeenCalled();
    expect(mock.download).not.toHaveBeenCalled();
  });

  it("refuses picker and link changes on closed records without blocking reads", async () => {
    mock.editable.mockResolvedValue(false);
    mock.search.mockResolvedValue({ items: [], more: false });
    mock.link.mockResolvedValue(true);
    for (const response of [await GET(request("?q=plan"), page), await POST(write({ versionId: "v1" }), page)]) {
      expect(response.status).toBe(409);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(mock.scope).not.toHaveBeenCalled();
    expect(mock.search).not.toHaveBeenCalled();
    expect(mock.link).not.toHaveBeenCalled();
    expect((await GET(request(), page)).status).toBe(200);
    expect(mock.list).toHaveBeenCalledOnce();
    expect(mock.editable).toHaveBeenCalledTimes(2);
  });

  it("generates a picker for managers and refuses unauthorised or unrelated parameters", async () => {
    mock.search.mockResolvedValue({ items: [{ id: "v1", title: "Local example", version: 2 }], more: false });
    expect((await GET(request("?q=plan"), page)).status).toBe(200);
    expect(mock.strategic).toHaveBeenCalledWith([PERMISSIONS.TARGETS_MANAGE]);
    expect(mock.goal).toHaveBeenCalledWith({ actor: context.actor, id: "goal-a", access: "write" });
    expect(mock.search).toHaveBeenCalledWith(scope, "plan");
    expect((await GET(request("?q=plan&tenantId=club-b"), page)).status).toBe(400);
    expect((await GET(request("?offset=-1"), page)).status).toBe(400);
    expect((await GET(request("?q=p"), page)).status).toBe(400);
    expect(mock.search).toHaveBeenCalledOnce();
  });

  it.each([
    { isImpersonating: true, id: "operator", activeTenantId: "club-a" },
    { id: "other", activeTenantId: "club-a", effectiveUserId: "operator" },
    { id: "operator", activeTenantId: "club-b" },
    { id: "operator", activeTenantId: "club-a", actorUserId: "other" },
  ])("denies substituted write authority", async user => {
    mock.auth.mockResolvedValue({ user });
    expect((await POST(write({ versionId: "v1" }), page)).status).toBe(403);
    expect(mock.link).not.toHaveBeenCalled();
  });

  it("denies every private goal path if membership has been replaced or removed", async () => {
    mock.membership.mockResolvedValue(null);
    for (const response of [await GET(request(), page), await GET(request("?q=plan"), page),
      await GET(request("?reference=ref-a"), page), await POST(write({ versionId: "v1" }), page)]) {
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(mock.scope).not.toHaveBeenCalled();
    expect(mock.link).not.toHaveBeenCalled();
    expect(mock.download).not.toHaveBeenCalled();
  });

  it("masks list metadata if membership is revoked while reading", async () => {
    mock.membership.mockResolvedValueOnce({ id: "member-a" }).mockResolvedValue(null);
    mock.list.mockResolvedValue({ items: [{ id: "ref-a", title: "Private fixture" }], more: false });
    const response = await GET(request(), page);
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("Private fixture");
  });

  it("rechecks membership before opening content or saving a link", async () => {
    mock.findVersion.mockResolvedValue({id:"v1",documentId:"doc-a"});
    mock.membership.mockResolvedValueOnce({ id: "member-a" }).mockResolvedValue(null);
    expect((await GET(request("?reference=ref-a"),page)).status).toBe(404);
    expect(mock.download).not.toHaveBeenCalled();
    mock.membership.mockResolvedValueOnce({ id: "member-a" }).mockResolvedValue(null);
    expect((await POST(write({ versionId: "v1" }),page)).status).toBe(403);
    expect(mock.link).not.toHaveBeenCalled();
  });

  it("rejects a copied tenant or document identity and requires JSON", async () => {
    expect((await POST(write({ versionId: "v1", tenantId: "club-b" }), page)).status).toBe(400);
    expect((await POST(write({ versionId: "v1", documentId: "doc-b" }), page)).status).toBe(400);
    expect((await POST(write({ versionId: "v1" }, "text/plain"), page)).status).toBe(415);
    expect(mock.strategic).not.toHaveBeenCalled();
  });

  it("delegates only the authorised target and exact selected version to the link writer", async () => {
    mock.link.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await POST(write({ versionId: "v1" }), page)).status).toBe(200);
    expect(mock.link).toHaveBeenLastCalledWith(scope, "goal-a", "v1", { userId: "operator", tenantId: "club-a", membershipId: "member-a" });
    expect((await POST(write({ versionId: "unscanned" }), page)).status).toBe(404);
  });

  it("unlinks only a parent-bound reference for a live own-account manager", async () => {
    const remove = (suffix = "?reference=ref-a") => DELETE(new Request(request(suffix), { method: "DELETE" }), page);
    mock.unlink.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await remove()).status).toBe(200);
    expect(mock.unlink).toHaveBeenCalledWith(scope, "goal-a", "ref-a", { userId: "operator", tenantId: "club-a", membershipId: "member-a" });
    expect((await remove("?reference=other")).status).toBe(404);
    expect((await remove("?reference=ref-a&tenantId=club-b")).status).toBe(400);
    mock.editable.mockResolvedValueOnce(false);
    expect((await remove()).status).toBe(409);
    mock.membership.mockResolvedValueOnce(null);
    expect((await remove()).status).toBe(403);
    expect(mock.unlink).toHaveBeenCalledTimes(2);
  });

  it("withholds an unavailable reference before storage and rechecks the exact clean version at download", async () => {
    mock.findVersion.mockResolvedValueOnce(null).mockResolvedValue({ id: "v1", documentId: "doc-a" });
    expect((await GET(request("?reference=elsewhere"), page)).status).toBe(404);
    expect(mock.download).not.toHaveBeenCalled();
    mock.download.mockRejectedValueOnce(new WorkspaceDocumentDownloadServiceError("CONTENT_DELIVERY_BLOCKED", ""));
    expect((await GET(request("?reference=ref-a"), page)).status).toBe(404);
    const stream = new Blob(["sample"]).stream();
    mock.download.mockResolvedValue({ stream, filename: "sample.pdf" });
    const response = await GET(request("?reference=ref-a"), page);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("sample");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mock.findVersion).toHaveBeenLastCalledWith(scope, "goal-a", "ref-a");
    expect(mock.download).toHaveBeenLastCalledWith({
      tenantId: "club-a", actorUserId: "operator", documentId: "doc-a", versionId: "v1", requireCleanScan: true,
    });
  });
});
