// Offline Node 24 boundary checks. No hosted database, blob or scanner calls.
// Run with node --test scripts/workspace/document-delivery-scope.check.mjs
import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

const stubs = new Map([
  ["@prisma/client", `
    const values = (...names) => Object.fromEntries(names.map(name=>[name,name]));
    export const WorkspaceDocumentStatus = values("ACTIVE","ARCHIVED","TRASHED");
    export const WorkspaceDocumentVersionScanState = values("CLEAN","NOT_SCANNED","PENDING","SCANNING","SCAN_FAILED","INFECTED","BLOCKED");
    export const WorkspaceMalwareScanContentDeliveryEnforcement = values("LEGACY_PERMISSIVE","ENFORCED_CLEAN_ONLY");
  `],
  ["@/lib/db/prisma", "export const prisma = globalThis.testDocumentClient"],
  ["@/lib/workspace/storage/workspace-storage-provider-registry",
    "export function getWorkspaceStorageProvider(){throw Error('Unexpected external storage')}"],
  ["@/lib/workspace/audit/workspace-audit-actions",
    'export const WorkspaceAuditAction = {FILE_DELIVERY_BLOCKED:"FILE_DELIVERY_BLOCKED"}'],
  ["@/lib/workspace/audit/workspace-audit-write",
    "export const writeWorkspaceGovernanceAudit = (_,entry) => globalThis.deliveryAudit.push(entry)"],
]);
const hooks = registerHooks({
  resolve(id, context, next) {
    if (stubs.has(id)) return {url:"data:text/javascript,"+encodeURIComponent(stubs.get(id)),shortCircuit:true};
    if (id.startsWith("@/lib/workspace/")) {
      return {url:new URL("../../"+id.slice(2)+".ts",import.meta.url).href,shortCircuit:true};
    }
    return next(id,context);
  },
});

const client = globalThis.testDocumentClient = {};
const audit = globalThis.deliveryAudit = [];
const { downloadWorkspaceDocument } = await import("../../lib/workspace/document-download-service.ts");
hooks.deregister();

function fixture(historical, state, versionTenant = "alpha") {
  audit.length = 0;
  const versionId = historical ? "old" : "current";
  const version = { id: versionId, tenantId: versionTenant, documentId: "doc",
    filename: "fixture.txt", mimeType: "text/plain", storageKey: "private-" + versionId };
  const reads = [], scans = [];
  client.workspaceDocument = {
    async findFirst({where,select}) {
      assert.equal(where.tenantId, "alpha");
      assert.equal(where.id, "doc");
      if (historical) assert.deepEqual(select.versions.where, {id:versionId,tenantId:"alpha"});
      // Even an inconsistent relation returned by the adapter must fail closed.
      return {id:"doc", currentVersionId:"current", currentVersion:historical ? null : version,
        versions:historical ? [version] : []};
    },
  };
  client.workspaceDocumentVersionScan = {
    async findFirst({where}) {
      scans.push(where);
      return state ? {state} : null;
    },
  };
  client.workspaceMalwareScanEnforcementPolicy = {
    async findUnique() { throw Error("Clean-only requests must not use tenant defaults"); },
  };
  const download = () => downloadWorkspaceDocument({
    tenantId:"alpha", documentId:"doc", actorUserId:"reader", requireCleanScan:true,
    versionId:historical ? versionId : undefined,
    storageProvider:{
      async download({storageReference}) {
        reads.push(storageReference);
        return {ok:true,stream:new ReadableStream({start(c){c.close();}}),sizeBytes:0,
          filename:version.filename,contentType:version.mimeType};
      },
    },
  });
  return {download,reads,scans,versionId};
}

for (const historical of [false,true]) {
  const label = historical ? "historical" : "current";
  test(label+" mismatched tenant never reaches scan or storage", async () => {
    const {download,reads,scans} = fixture(historical,"CLEAN","beta");
    await assert.rejects(download(),{code:"DOCUMENT_NOT_FOUND"});
    assert.deepEqual(scans,[]);
    assert.deepEqual(reads,[]);
  });
  test(label+" clean version delivers only its bound storage key", async () => {
    const {download,reads,scans,versionId} = fixture(historical,"CLEAN");
    await download();
    assert.deepEqual(scans,[{tenantId:"alpha",workspaceDocumentVersionId:versionId},{tenantId:"alpha",workspaceDocumentVersionId:versionId}]);
    assert.deepEqual(reads,["private-"+versionId]);
    assert.equal(audit.length,0);
  });
  for (const state of [null,"NOT_SCANNED","PENDING","SCANNING","SCAN_FAILED","INFECTED","BLOCKED"]) {
    test(label+" denies "+(state ?? "missing scan")+" with clean-only delivery", async () => {
      const {download,reads,scans,versionId} = fixture(historical,state);
      await assert.rejects(download(),{code:"CONTENT_DELIVERY_BLOCKED"});
      assert.deepEqual(scans,[{tenantId:"alpha",workspaceDocumentVersionId:versionId}]);
      assert.deepEqual(reads,[]);
      assert.equal(audit.length,1);
      assert.equal(audit[0].tenantId,"alpha");
      assert.equal(audit[0].workspaceDocumentVersionId,versionId);
      assert.equal(audit[0].outcome,"DENIED");
    });
  }
}
