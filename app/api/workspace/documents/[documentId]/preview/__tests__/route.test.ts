import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireWorkspaceApiActor: vi.fn(),
  assertWorkspaceDocumentReadWithOptionalBreakGlass: vi.fn(),
  getTenantFromSession: vi.fn(),
  getDocument: vi.fn(),
  download: vi.fn(),
  scanGate: vi.fn(),
  photoActive: vi.fn(),
}));

vi.mock("@/lib/db/prisma",()=>({prisma:{workspaceDocumentVersion:{findFirst:mocks.photoActive}}}));

vi.mock("@/lib/workspace/workspace-api-actor", () => ({
  requireWorkspaceApiActor: mocks.requireWorkspaceApiActor,
}));

vi.mock("@/lib/workspace/governance/workspace-governance-read-authorization", () => ({
  assertWorkspaceDocumentReadWithOptionalBreakGlass: (...args: unknown[]) =>
    mocks.assertWorkspaceDocumentReadWithOptionalBreakGlass(...args),
}));

vi.mock("@/lib/tenants/queries", () => ({
  getTenantFromSession: mocks.getTenantFromSession,
}));

vi.mock("@/lib/workspace/document-version-access-service", () => ({
  WorkspaceDocumentVersionAccessError: class extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  },
  getWorkspaceDocumentVersionForDownload: mocks.getDocument,
}));

vi.mock("@/lib/workspace/upload-storage", () => ({
  getWorkspaceStorageProvider: vi.fn(() => ({
    download: mocks.download,
  })),
}));

vi.mock("@/lib/workspace/malware-scan/content-delivery-gate", () => ({
  assertWorkspaceVersionSafeForDelivery: mocks.scanGate,
  WorkspaceContentDeliveryBlockedError: class WorkspaceContentDeliveryBlockedError extends Error {},
}));

import { createMockWorkspaceApiActorSuccess } from "@/lib/test/mock-workspace-api-actor";
import { WorkspaceContentDeliveryBlockedError } from "@/lib/workspace/malware-scan/content-delivery-gate";
import { GET } from "@/app/api/workspace/documents/[documentId]/preview/route";

describe("Workspace private preview security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.photoActive.mockReset().mockResolvedValue({id:"version-a"});
    mocks.scanGate.mockReset().mockResolvedValue({scanState:"CLEAN"});
    mocks.requireWorkspaceApiActor.mockResolvedValue(
      createMockWorkspaceApiActorSuccess({
        tenantId: "tenant-a",
        userId: "user-a",
        viewableDocumentIds: ["document-a"],
      }),
    );
    mocks.getTenantFromSession.mockResolvedValue({
      id: "tenant-a",
      key: "tenant-a",
      status: "ACTIVE",
    });
    mocks.getDocument.mockResolvedValue({
      documentId: "document-a",
      versionId: "version-a",
      filename: "private.png",
      mimeType: "image/png",
      sizeBytes: 3,
      storageKey:
        "workspace/tenant-a/document-a/v1/private.png",
      storageProvider: "vercel-blob",
      checksum: null,
    });
    mocks.download.mockResolvedValue({
      ok: true,
      stream: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]));
          controller.close();
        },
      }),
      filename: "private.png",
      contentType: "image/png",
      contentDisposition: 'attachment; filename="private.png"',
      sizeBytes: 3,
      etag: "etag-a",
    });
  });

  it.each([
    { id: "tenant-b", status: "ACTIVE" },
    { id: "tenant-a", status: "INACTIVE" },
    { id: "tenant-a", status: "ARCHIVED" },
  ])("rejects %o before resolving a preview version", async (tenant) => {
    mocks.getTenantFromSession.mockResolvedValueOnce(tenant);
    const response = await GET(
      new Request("http://localhost/api/workspace/documents/document-a/preview?versionId=version-a"),
      { params: Promise.resolve({ documentId: "document-a" }) },
    );
    expect(response.status).toBe(404);
    expect(mocks.getDocument).not.toHaveBeenCalled();
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it("uses the session tenant and prevents private response caching", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/workspace/documents/document-a/preview",
      ),
      { params: Promise.resolve({ documentId: "document-a" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(
      "private, no-store",
    );
    expect(mocks.getDocument).toHaveBeenCalledWith({
      tenantId: "tenant-a",
      actorUserId: "user-a",
      documentId: "document-a",
      versionId: null,
    });
    expect(mocks.download).toHaveBeenCalledWith({
      storageReference:
        "workspace/tenant-a/document-a/v1/private.png",
      filename: "private.png",
      mimeType: "image/png",
    });
  });

  it("does not touch storage for a foreign or missing document ID", async () => {
    mocks.getDocument.mockResolvedValue(null);

    const response = await GET(
      new Request(
        "http://localhost/api/workspace/documents/document-b/preview",
      ),
      { params: Promise.resolve({ documentId: "document-b" }) },
    );

    expect(response.status).toBe(404);
    expect(mocks.download).not.toHaveBeenCalled();
  });
  function request() {return new Request("http://localhost/api/workspace/documents/document-a/preview?versionId=version-a")}
  const params={params:Promise.resolve({documentId:"document-a"})};
  function openStorage(contentType="image/png") {
    const cancel=vi.fn();
    mocks.download.mockResolvedValue({ok:true,stream:new ReadableStream({cancel}),contentType,filename:"private.png",sizeBytes:3});
    return cancel;
  }
  it("never streams attacker-controlled content type",async()=>{
    const cancel=openStorage("text/html");
    const response=await GET(request(),params);
    expect(response.status).toBe(415);expect(response.headers.get("cache-control")).toBe("private, no-store");expect(cancel).toHaveBeenCalled();
  });
  it("closes storage when fresh account access is revoked during the open",async()=>{
    const cancel=openStorage();
    mocks.requireWorkspaceApiActor.mockResolvedValueOnce(createMockWorkspaceApiActorSuccess({tenantId:"tenant-a",userId:"user-a",viewableDocumentIds:["document-a"]})).mockResolvedValueOnce({ok:false,status:403,error:"Forbidden",session:null});
    const response=await GET(request(),params);
    expect(response.status).toBe(404);expect(cancel).toHaveBeenCalled();
    expect(mocks.requireWorkspaceApiActor).toHaveBeenLastCalledWith("workspace.view",{fresh:true});
  });
  it("closes storage if the version becomes quarantined during provider open",async()=>{
    const cancel=openStorage();
    mocks.scanGate.mockResolvedValueOnce({scanState:"CLEAN"}).mockRejectedValueOnce(new WorkspaceContentDeliveryBlockedError("INFECTED",{allowed:false,reason:"INFECTED"}));
    const response=await GET(request(),params);
    expect(response.status).toBe(403);expect(cancel).toHaveBeenCalled();
  });

  const photoRequest=()=>new Request("http://localhost/api/workspace/documents/document-a/preview?versionId=version-a&materialPhoto=1");
  it("forces normal ACL and positive clean scan for pinned article images",async()=>{
    const response=await GET(photoRequest(),params);
    expect(response.status).toBe(200);
    expect(mocks.assertWorkspaceDocumentReadWithOptionalBreakGlass).toHaveBeenCalledTimes(2);
    for(const [call] of mocks.assertWorkspaceDocumentReadWithOptionalBreakGlass.mock.calls)expect(call.breakGlass).toBe("disallowed");
    expect(mocks.scanGate.mock.calls.every(([,input])=>input.requireCleanScan===true)).toBe(true);
    expect(mocks.photoActive).toHaveBeenCalledTimes(2);
  });
  it("rejects current-version fallback, non-image and unavailable clean version",async()=>{
    expect((await GET(new Request("http://localhost/api/workspace/documents/document-a/preview?materialPhoto=1"),params)).status).toBe(404);
    mocks.photoActive.mockResolvedValueOnce(null);
    expect((await GET(photoRequest(),params)).status).toBe(404);
    expect(mocks.download).not.toHaveBeenCalled();
  });
  it("cancels photo stream if clean active version changes during storage open",async()=>{
    const cancel=openStorage();
    mocks.photoActive.mockResolvedValueOnce({id:"version-a"}).mockResolvedValueOnce(null);
    expect((await GET(photoRequest(),params)).status).toBe(404);
    expect(cancel).toHaveBeenCalled();
  });

});
