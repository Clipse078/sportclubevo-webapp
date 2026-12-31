import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  requireWorkspaceApiActor: vi.fn(),
  buildWorkspaceReadWhere: vi.fn(),
  assertWorkspaceAccess: vi.fn(),
  getTenantFromSession: vi.fn(),
  downloadWorkspaceDocument: vi.fn(),
}));

vi.mock("@/lib/workspace/workspace-api-actor", () => ({
  requireWorkspaceApiActor: mocks.requireWorkspaceApiActor,
}));

vi.mock("@/lib/workspace/access/query-predicate", () => ({
  buildWorkspaceReadWhere: mocks.buildWorkspaceReadWhere,
}));

vi.mock("@/lib/workspace/access/workspace-authorization", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/workspace/access/workspace-authorization")>();
  return {
    ...actual,
    assertWorkspaceAccess: (...args: unknown[]) => mocks.assertWorkspaceAccess(...args),
  };
});

vi.mock("@/lib/tenants/queries", () => ({
  getTenantFromSession: mocks.getTenantFromSession,
}));

vi.mock("@/lib/workspace/document-download-service", () => {
  class WorkspaceDocumentDownloadServiceError extends Error {
    readonly code: string;

    constructor(code: string, message: string) {
      super(message);
      this.name = "WorkspaceDocumentDownloadServiceError";
      this.code = code;
    }
  }

  return {
    WorkspaceDocumentDownloadServiceError,
    downloadWorkspaceDocument: mocks.downloadWorkspaceDocument,
  };
});

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createMockWorkspaceApiActorSuccess } from "@/lib/test/mock-workspace-api-actor";
import { GET } from "@/app/api/workspace/documents/[documentId]/download/route";

const ACTOR_USER_ID = "user-1";
const TENANT_ID = "tenant-1";
const TENANT_KEY = "fc-allschwil";
const DOCUMENT_ID = "1234567890abcdef1234567890abcdef";
const STORAGE_KEY =
  "workspace/fc-allschwil/1234567890abcdef1234567890abcdef/v1/Trainer-Handbuch.pdf";

const downloadableDocument = {
  documentId: DOCUMENT_ID,
  documentName: "Trainer-Handbuch",
  versionId: "version-1",
  versionNumber: 1,
  filename: "Trainer-Handbuch.pdf",
  mimeType: "application/pdf",
  sizeBytes: 16,
  storageKey: STORAGE_KEY,
  checksum:
    "1111111111111111111111111111111111111111111111111111111111111111",
};

function mockAuthorizedSession(
  overrides: {
    tenantId?: string | null;
    userId?: string | null;
  } = {},
) {
  const tenantId =
    overrides.tenantId === undefined
      ? TENANT_ID
      : overrides.tenantId;
  const userId =
    overrides.userId === undefined ? ACTOR_USER_ID : overrides.userId;

  if (!tenantId || !userId) {
    mocks.requireWorkspaceApiActor.mockResolvedValue({
      ok: false,
      status: 403,
      error: "Authenticated tenant and user are required.",
      session: {
        user: {
          id: userId,
          activeTenantId: tenantId,
        },
      },
    });
    return;
  }

  mocks.requireWorkspaceApiActor.mockResolvedValue(
    createMockWorkspaceApiActorSuccess({
      tenantId,
      userId,
      viewableDocumentIds: [DOCUMENT_ID],
    }),
  );
}


function makeRequest(): Request {
  return new Request(
    `http://localhost/api/workspace/documents/${DOCUMENT_ID}/download`,
    {
      method: "GET",
    },
  );
}

function makeParams() {
  return {
    params: Promise.resolve({
      documentId: DOCUMENT_ID,
    }),
  };
}

describe(
  "GET /api/workspace/documents/[documentId]/download",
  () => {
    beforeEach(() => {
      vi.clearAllMocks();

      mockAuthorizedSession();

    mocks.buildWorkspaceReadWhere.mockResolvedValue({
      folderIds: ["folder-1"],
      documentIds: ["document-1", "doc-1"],
      folderWhere: {},
      documentWhere: {},
    });

      mocks.getTenantFromSession.mockResolvedValue({
        id: TENANT_ID,
        key: TENANT_KEY,
        status: "ACTIVE",
      });

      mocks.downloadWorkspaceDocument.mockResolvedValue({
        stream: new ReadableStream(),
        filename: downloadableDocument.filename,
        contentType: downloadableDocument.mimeType,
        sizeBytes: downloadableDocument.sizeBytes,
        etag: '"download-etag"',
      });
    });

    it("requires WORKSPACE_VIEW before resolving the tenant", async () => {
      mocks.requireWorkspaceApiActor.mockResolvedValue({
        ok: false,
        status: 403,
        error: "Forbidden",
        session: null,
      });

      const response = await GET(
        makeRequest(),
        makeParams(),
      );

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error: "Forbidden",
      });

      expect(
        mocks.requireWorkspaceApiActor,
      ).toHaveBeenCalledWith(
        PERMISSIONS.WORKSPACE_VIEW,
      );

      expect(
        mocks.getTenantFromSession,
      ).not.toHaveBeenCalled();

      expect(
        mocks.downloadWorkspaceDocument,
      ).not.toHaveBeenCalled();
    });

    it("returns 403 when the session has no tenant", async () => {
      mockAuthorizedSession({ tenantId: null });

      const response = await GET(
        makeRequest(),
        makeParams(),
      );

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error: "Authenticated tenant and user are required.",
      });

      expect(
        mocks.getTenantFromSession,
      ).not.toHaveBeenCalled();

      expect(
        mocks.downloadWorkspaceDocument,
      ).not.toHaveBeenCalled();
    });

    it.each([
      { id: "other-club", status: "ACTIVE" },
      { id: TENANT_ID, status: "INACTIVE" },
      { id: TENANT_ID, status: "ARCHIVED" },
    ])("denies download before delivery for %o", async (tenant) => {
      mocks.getTenantFromSession.mockResolvedValueOnce(tenant);
      const response = await GET(makeRequest(), makeParams());
      expect(response.status).toBe(404);
      expect(mocks.downloadWorkspaceDocument).not.toHaveBeenCalled();
    });

    it.each(["effective user", "identity", "membership", "graph"] as const)(
      "denies a mismatched %s before delivery", async (field) => {
        const access = createMockWorkspaceApiActorSuccess({
          tenantId: TENANT_ID, userId: ACTOR_USER_ID, viewableDocumentIds: [DOCUMENT_ID],
        });
        if (field === "effective user") access.actorUserId = "other-user";
        else access.actor[field].tenantId = "other-club";
        mocks.requireWorkspaceApiActor.mockResolvedValueOnce(access);
        const response = await GET(makeRequest(), makeParams());
        expect(response.status).toBe(404);
        expect(mocks.downloadWorkspaceDocument).not.toHaveBeenCalled();
      },
    );

    it("returns 404 when the document is unavailable", async () => {
      const { WorkspaceDocumentDownloadServiceError } = await import(
        "@/lib/workspace/document-download-service"
      );

      mocks.downloadWorkspaceDocument.mockRejectedValue(
        new WorkspaceDocumentDownloadServiceError(
          "DOCUMENT_NOT_FOUND",
          "Dokument nicht gefunden.",
        ),
      );

      const response = await GET(
        makeRequest(),
        makeParams(),
      );

      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({
        error: "Dokument nicht gefunden.",
        code: "DOCUMENT_NOT_FOUND",
      });
    });

    it("streams the file with download headers", async () => {
      const content = new TextEncoder().encode(
        "document-content",
      );

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(content);
          controller.close();
        },
      });

      mocks.downloadWorkspaceDocument.mockResolvedValue({
        stream,
        filename: downloadableDocument.filename,
        contentType: "application/pdf",
        sizeBytes: content.byteLength,
        etag: '"download-etag"',
      });

      const response = await GET(
        makeRequest(),
        makeParams(),
      );

      expect(response.status).toBe(200);
      expect(await response.text()).toBe(
        "document-content",
      );

      expect(response.headers.get("content-type")).toBe(
        "application/pdf",
      );

      expect(
        response.headers.get("content-disposition"),
      ).toContain('attachment; filename="Trainer-Handbuch.pdf"');

      expect(
        response.headers.get("content-length"),
      ).toBe(String(content.byteLength));

      expect(response.headers.get("etag")).toBe(
        '"download-etag"',
      );

      expect(response.headers.get("cache-control")).toBe(
        "private, no-store",
      );

      expect(
        response.headers.get("x-content-type-options"),
      ).toBe("nosniff");

      expect(mocks.downloadWorkspaceDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: TENANT_ID,
          documentId: DOCUMENT_ID,
          actorUserId: ACTOR_USER_ID,
        }),
      );
    });
    it("does not release an opened stream when the account is revoked before delivery",async()=>{
      const cancel=vi.fn();
      mocks.downloadWorkspaceDocument.mockResolvedValue({stream:new ReadableStream({cancel}),filename:"file.pdf",contentType:"application/pdf",sizeBytes:16,etag:null});
      mocks.requireWorkspaceApiActor.mockResolvedValueOnce(createMockWorkspaceApiActorSuccess({tenantId:TENANT_ID,userId:ACTOR_USER_ID,viewableDocumentIds:[DOCUMENT_ID]})).mockResolvedValueOnce({ok:false,status:403,error:"Forbidden",session:null});
      const response=await GET(makeRequest(),makeParams());
      expect(response.status).toBe(404);expect(cancel).toHaveBeenCalled();expect(response.headers.get("cache-control")).toBe("private, no-store");
    });
  },
);
