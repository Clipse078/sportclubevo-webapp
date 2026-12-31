import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { canRunDbMutatingIntegrationTests } from "@/lib/test/safe-test-database";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const f = vi.hoisted(() => ({
  db: undefined as PrismaClient | undefined,
  auth: vi.fn(), context: vi.fn(), download: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return f.db; } }));
vi.mock("@/auth", () => ({ auth: f.auth }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: f.context }));
vi.mock("@/lib/visibility/visibility-guards", () => ({ requireTargetAccess: async () => ({ ok: true }) }));
vi.mock("@/lib/workspace/storage/workspace-storage-provider-registry", () => ({
  getWorkspaceStorageProvider: () => ({ download: f.download }),
}));

import { GET, POST } from "@/app/api/targets/[id]/documents/route";
import { listAuthorizedWorkspaceDocumentVersions, resolveWorkspaceDocumentVersionForLink } from "../reference/workspace-version-link-validation";
import { resolveExactVersionReferencePresentations } from "../reference/resolve-workspace-version-references";
import { searchWorkspaceDocumentsForTaskLink } from "../document-access";

const run = canRunDbMutatingIntegrationTests() ? describe : describe.skip;
run("private development references — disposable database, synthetic storage", () => {
  const tenantId = randomUUID();
  const otherClub = randomUUID();
  const userId = randomUUID();
  const personId = randomUUID();
  const membershipId = randomUUID();
  const replacementPersonId = randomUUID();
  const targetId = randomUUID();
  const ctx = { tenantId, userId, permissionKeys: [PERMISSIONS.WORKSPACE_VIEW, PERMISSIONS.TARGETS_MANAGE] };
  const docs = Array.from({ length: 6 }, () => randomUUID());
  const [primary, sibling, held, revoked, privateDoc, otherDoc] = docs;
  const version = (id: string) => "v-" + id;
  const mismatched = randomUUID();
  let db: PrismaClient;
  let pool: ReturnType<typeof createSafeTestPrismaClient>["pool"];

  beforeAll(async () => {
    ({ prisma: db, pool } = createSafeTestPrismaClient());
    f.db = db;
    f.auth.mockResolvedValue({ user: { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId } });
    f.context.mockResolvedValue({ ok: true, context: { actor: ctx, tenantId, actorUserId: userId } });
    await db.tenant.createMany({ data: [tenantId, otherClub].map(id => ({ id, key: id, name: "Synthetic club" })) });
    await db.user.create({ data: { id: userId, tenantId, email: userId + "@fixture.invalid",
      firstName: "Synthetic", lastName: "Reader", passwordHash: "!" } });
    await db.tenantMembership.create({ data: { id: membershipId, tenantId, userId, isActive: true } });
    await db.person.create({ data: { id: personId, userId, tenantId, firstName: "Synthetic", lastName: "Reader" } });
    await db.person.create({ data: { id: replacementPersonId, tenantId, firstName: "Synthetic", lastName: "Other" } });
    await db.target.create({ data: { id: targetId, tenantId, title: "Synthetic goal", status: "ACTIVE" } });
    await db.workspaceDocument.createMany({ data: docs.map(id => ({
      id, tenantId: id === otherDoc ? otherClub : tenantId, name: "Fixture " + id, accessInheritanceMode: "EXPLICIT" as const,
    })) });
    await db.workspaceAccessGrant.createMany({ data: [primary, sibling, held, revoked, privateDoc].map(documentId => ({
      tenantId, documentId, resourceType: "DOCUMENT" as const, subjectType: "PERSON" as const,
      personId: documentId === privateDoc ? replacementPersonId : personId, accessLevel: "VIEW" as const,
    })) });
    const fields = { filename: "sample.txt", mimeType: "text/plain", sizeBytes: 1, storageKey: "synthetic-key" };
    await db.workspaceDocumentVersion.createMany({ data: docs.map(documentId => ({
      ...fields, id: version(documentId), documentId, tenantId: documentId === otherDoc ? otherClub : tenantId, versionNumber: 1,
    })) });
    // Inconsistent legacy metadata must never supply another club's filename or current selection.
    await db.workspaceDocumentVersion.create({ data: { ...fields, id: mismatched, tenantId: otherClub,
      documentId: primary, versionNumber: 2, filename: "other-club.txt" } });
    for (const id of [primary, sibling, held, revoked]) {
      await db.workspaceDocument.update({ where: { id }, data: {
        currentVersionId: id === primary ? mismatched : id === sibling ? version(privateDoc) : version(id),
      } });
    }
    await db.workspaceDocumentVersionScan.createMany({ data: [held, revoked].map(id => ({
      tenantId, workspaceDocumentVersionId: version(id), state: "CLEAN" as const,
    })) });
  }, 30000);

  afterAll(async () => { await db?.$disconnect(); await pool?.end(); });

  it("shows only the requested club's versions and preserves valid explicit selections", async () => {
    const result = await listAuthorizedWorkspaceDocumentVersions(ctx, primary);
    expect(result).toEqual({ ok: true, currentVersionId: null, versions: [
      { id: version(primary), versionNumber: 1, filename: "sample.txt", createdAt: expect.any(String) },
    ] });
    expect(await resolveWorkspaceDocumentVersionForLink(ctx, {
      documentId: primary, workspaceDocumentVersionId: version(primary),
    })).toMatchObject({ tenantId, documentId: primary, workspaceDocumentVersionId: version(primary) });
  });

  it("withholds an unrelated current pointer even within the same club", async () => {
    expect(await listAuthorizedWorkspaceDocumentVersions(ctx, sibling)).toMatchObject({ ok: true, currentVersionId: null });
    expect(await listAuthorizedWorkspaceDocumentVersions(ctx, held)).toMatchObject({ ok: true, currentVersionId: version(held) });
    for (const id of [privateDoc, otherDoc]) expect(await listAuthorizedWorkspaceDocumentVersions(ctx, id)).toEqual({ ok: false });
  });

  it("keeps the existing link, rechecks scan and revocation on each request and never opens blocked storage", async () => {
    const route = { params: Promise.resolve({ id: targetId }) };
    const url = "http://localhost/api/targets/" + targetId + "/documents";
    const link = await POST(new Request(url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ versionId: version(revoked) }),
    }), route);
    expect(link.status).toBe(200);
    const items = await (await GET(new Request(url), route)).json();
    expect(items.items).toHaveLength(1);
    const referenceId = items.items[0].id;
    const get = () => GET(new Request(url + "?reference=" + referenceId), route);
    const rows = [{ referenceId, workspaceDocumentVersionId: version(revoked) }];
    const presentation = async () => (await resolveExactVersionReferencePresentations(ctx, rows)).get(referenceId);
    expect(await presentation()).toMatchObject({ accessible: true, versionId: version(revoked) });
    f.download.mockResolvedValueOnce({ ok: true, stream: new Blob(["x"]).stream(), sizeBytes: 1, filename: "sample.txt",
      contentType: "text/plain", contentDisposition: "attachment", etag: "synthetic" });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe("x");
    expect(f.download).toHaveBeenCalledWith(expect.objectContaining({ storageReference: "synthetic-key" }));
    const where = { workspaceDocumentVersionId: version(revoked) };
    await db.workspaceDocumentVersionScan.update({ where, data: { state: "PENDING" } });
    expect((await get()).status).toBe(404);
    await db.workspaceDocumentVersionScan.update({ where, data: { state: "CLEAN" } });
    await db.workspaceAccessGrant.updateMany({ where: { tenantId, personId, documentId: revoked },
      data: { personId: replacementPersonId } });
    expect((await get()).status).toBe(404);
    expect(await listAuthorizedWorkspaceDocumentVersions(ctx, revoked)).toEqual({ ok: false });
    expect(await presentation()).toEqual({ accessible: false, referenceId });
    expect(await searchWorkspaceDocumentsForTaskLink(ctx, revoked)).toEqual([]);
    expect(f.download).toHaveBeenCalledOnce();
    expect(await db.targetDocumentReference.count({ where: { tenantId, id: referenceId, ...where } })).toBe(1);
  }, 20000);
});
