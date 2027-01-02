import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { readWorkspaceLifecycleRows } from "../lifecycle/read-lifecycle-rows";

it("does not load unused archived or trashed rows on the active workspace", async () => {
  const archived=vi.fn(async()=>["archived"]);
  const trash=vi.fn(async()=>["trash"]);
  expect(await Promise.all([readWorkspaceLifecycleRows("active","archived",archived),readWorkspaceLifecycleRows("active","trash",trash)])).toEqual([[],[]]);
  expect(archived).not.toHaveBeenCalled();
  expect(trash).not.toHaveBeenCalled();
});
it("loads exactly the requested lifecycle and propagates its original failure", async () => {
  const archived=vi.fn(async()=>["archived"]);
  const trash=vi.fn(async()=>["trash"]);
  expect(await Promise.all([readWorkspaceLifecycleRows("archived","archived",archived),readWorkspaceLifecycleRows("archived","trash",trash)])).toEqual([["archived"],[]]);
  expect(archived).toHaveBeenCalledOnce();
  expect(trash).not.toHaveBeenCalled();
  expect(await readWorkspaceLifecycleRows("trash","trash",trash)).toEqual(["trash"]);
  expect(trash).toHaveBeenCalledOnce();
  const failure=new Error("scoped read denied");
  await expect(readWorkspaceLifecycleRows("trash","trash",async()=>{throw failure;})).rejects.toBe(failure);
});
it("retains authorized selected-document and direct-link branches but defers their server graph",()=>{
  const src=readFileSync(join(process.cwd(),"app/(admin)/(workspace-index)/dashboard/workspace/page.tsx"),"utf8");
  expect(src).toContain("resolveWorkspaceDocumentDirectLinkAccess");
  expect(src).toContain("resolveWorkspaceDocumentVersionDirectLinkAccess");
  expect(src).toContain("if (!linkAccess.allowed) notFound()");
  expect(src).toContain("if (!versionAccess.allowed) notFound()");
  expect(src).not.toMatch(/^import .*WorkspaceDocumentInspectorServer.*from/m);
  expect(src).not.toMatch(/^import .*WorkspaceDirectDocumentPanel.*from/m);
  expect(src).toContain('await import("@/components/admin/workspace/inspector/WorkspaceDocumentInspectorServer")');
  expect(src).toContain('await import("@/components/admin/workspace/WorkspaceDirectDocumentPanel")');
  expect(src).toContain('inspectorDocument != null ? (');
  expect(src).toContain('inspectorDocument && directLinkLifecycle === "ACTIVE"');
  expect(src).toContain("readWorkspaceLifecycleRows(lifecycleView, \"archived\", () => getArchivedWorkspaceFolders(tenantId, readWhere.folderIds))");
});
