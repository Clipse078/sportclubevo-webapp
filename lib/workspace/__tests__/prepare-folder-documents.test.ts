import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceFolderDto } from "@/lib/workspace/dto";

const mocks = vi.hoisted(() => ({ list: vi.fn(), enrich: vi.fn() }));
vi.mock("@/lib/workspace/document-service", () => ({ listWorkspaceDocuments: mocks.list }));
vi.mock("@/lib/workspace/enrich-workspace-document-list-scan", () => ({ enrichWorkspaceDocumentListWithCurrentVersionScan: mocks.enrich }));
import { prepareWorkspaceFolderDocuments } from "@/lib/workspace/prepare-folder-documents";

const folder = { id: "authorized-folder", children: [] } as unknown as WorkspaceFolderDto;
const raw = [{ id: "allowed-file" }];
const enriched = [{ id: "allowed-file", currentVersion: { scan: { contentAvailable: true } } }];

describe("authorized workspace selected folder preparation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.list.mockResolvedValue(raw);
    mocks.enrich.mockResolvedValue(enriched);
  });
  it("waits for the selected folder's actual authorization, then starts the scoped file and scan reads without another route await", async () => {
    let resolveFolder!: (value: WorkspaceFolderDto | null) => void;
    const pendingFolder = new Promise<WorkspaceFolderDto | null>(resolve => { resolveFolder = resolve; });
    const pending = prepareWorkspaceFolderDocuments({ folder: pendingFolder, tenantId: "tenant-a", authorizedDocumentIds: ["allowed-file"] });
    expect(mocks.list).not.toHaveBeenCalled();
    resolveFolder(folder);
    await expect(pending).resolves.toBe(enriched);
    expect(mocks.list).toHaveBeenCalledTimes(1);
    expect(mocks.list).toHaveBeenCalledWith({ tenantId: "tenant-a", folderId: "authorized-folder", authorizedDocumentIds: ["allowed-file"] });
    expect(mocks.enrich).toHaveBeenCalledTimes(1);
    expect(mocks.enrich).toHaveBeenCalledWith("tenant-a", raw);
  });
  it("never reads files or scan metadata through an absent or denied folder", async () => {
    await expect(prepareWorkspaceFolderDocuments({ folder: Promise.resolve(null), tenantId: "tenant-b", authorizedDocumentIds: ["direct-file"] })).resolves.toBeNull();
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.enrich).not.toHaveBeenCalled();
  });
  it("retains an authorized empty folder and exact actor document scope", async () => {
    mocks.list.mockResolvedValueOnce([]);
    mocks.enrich.mockResolvedValueOnce([]);
    await expect(prepareWorkspaceFolderDocuments({ folder: Promise.resolve(folder), tenantId: "tenant-c", authorizedDocumentIds: [] })).resolves.toEqual([]);
    expect(mocks.list).toHaveBeenCalledTimes(1);
    expect(mocks.list).toHaveBeenCalledWith({ tenantId: "tenant-c", folderId: "authorized-folder", authorizedDocumentIds: [] });
    expect(mocks.enrich).toHaveBeenCalledTimes(1);
    expect(mocks.enrich).toHaveBeenCalledWith("tenant-c", []);
  });
  it("propagates a failed authorized read, never treating it as an empty list", async () => {
    const error = new Error("read failed");
    mocks.list.mockRejectedValueOnce(error);
    await expect(prepareWorkspaceFolderDocuments({ folder: Promise.resolve(folder), tenantId: "tenant-d", authorizedDocumentIds: ["allowed-file"] })).rejects.toBe(error);
    expect(mocks.enrich).not.toHaveBeenCalled();
  });
});
