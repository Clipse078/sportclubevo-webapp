import { randomUUID } from "node:crypto";
import type { PrismaClient, WorkspaceDocumentVersionScanState } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { canRunDbMutatingIntegrationTests } from "@/lib/test/safe-test-database";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import type { StrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const fixture = vi.hoisted(() => ({ db: undefined as PrismaClient | undefined, allowedIds: [] as string[] }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));
vi.mock("@/lib/workspace/access/actor-context", () => ({
  resolveWorkspaceActorFromSessionUser: vi.fn(async (input: { tenantId: string }) => ({ identity: { tenantId: input.tenantId } })),
}));
vi.mock("@/lib/workspace/access/query-predicate", async importOriginal => {
  const { buildWorkspaceReadWhereFromIds } = await importOriginal<typeof import("@/lib/workspace/access/query-predicate")>();
  return {
    buildWorkspaceReadWhere: async (actor: { identity: { tenantId: string } }) =>
      buildWorkspaceReadWhereFromIds({ tenantId: actor.identity.tenantId, folderIds: [], documentIds: fixture.allowedIds }),
  };
});

import {
  createTargetDocumentScope, findTargetDownloadVersion, linkTargetDocumentVersion,
  listTargetDocuments, searchTargetDocumentOptions,
} from "../target-document-references";

const run = canRunDbMutatingIntegrationTests() ? describe : describe.skip;
run("goal document references with disposable PostgreSQL", () => {
  const prefix = "goalref-" + randomUUID();
  const alpha = prefix + "-a";
  const beta = prefix + "-b";
  const actorId = prefix + "-actor";
  const goal = prefix + "-goal";
  const sibling = prefix + "-sibling";
  const foreign = prefix + "-foreign-goal";
  const prefixOf = (suffix: string) => prefix + "-" + suffix;
  const context = {
    tenantId: alpha, actorUserId: actorId,
    actor: { permissionKeys: [PERMISSIONS.TARGETS_MANAGE, PERMISSIONS.WORKSPACE_VIEW] },
  } as StrategicApiContext;

  let db: PrismaClient;
  let pool: ReturnType<typeof createSafeTestPrismaClient>["pool"];

  beforeAll(async () => {
    ({ prisma: db, pool } = createSafeTestPrismaClient());
    fixture.db = db;
    await db.tenant.createMany({ data: [alpha, beta].map(id => ({ id, key: id, name: "Synthetic club" })) });
    await db.user.create({ data: {
      id: actorId, email: actorId + "@example.invalid", firstName: "Synthetic", lastName: "Operator",
      passwordHash: "fixture-disabled", isActive: false,
    } });
    await db.target.createMany({ data: [goal, sibling, foreign].map(id => ({
      id, title: "Synthetic goal", tenantId: id === foreign ? beta : alpha,
    })) });
    const rows = [
      { label: "clean", state: "CLEAN", readable: true, tenantId: alpha },
      { label: "pending", state: "PENDING", readable: true, tenantId: alpha },
      { label: "missing", state: null, readable: true, tenantId: alpha },
      { label: "infected", state: "INFECTED", readable: true, tenantId: alpha },
      { label: "private", state: "CLEAN", readable: false, tenantId: alpha },
      { label: "foreign", state: "CLEAN", readable: true, tenantId: beta },
      { label: "archived", state: "CLEAN", readable: true, tenantId: alpha },
      ...Array.from({ length: 24 }, (_, i) => ({ label: "active-" + i, state: "CLEAN" as const, readable: true, tenantId: alpha })),
    ] satisfies { label: string; state: WorkspaceDocumentVersionScanState | null; readable: boolean; tenantId: string }[];
    fixture.allowedIds = rows.filter(row => row.readable).map(row => prefixOf("d-" + row.label));
    await db.workspaceDocument.createMany({ data: rows.map(row => ({
      id: prefixOf("d-" + row.label), tenantId: row.tenantId,
      name: "Local fixture " + row.label, status: row.label === "archived" ? "ARCHIVED" : "ACTIVE",
    })) });
    await db.workspaceDocumentVersion.createMany({ data: rows.map(row => ({
      id: prefixOf("v-" + row.label), documentId: prefixOf("d-" + row.label),
      tenantId: row.tenantId, versionNumber: 1, filename: "fixture.txt", mimeType: "text/plain", sizeBytes: 1,
      storageKey: "disposable-fixture-placeholder",
    })) });
    for (const row of rows) {
      await db.workspaceDocument.update({
        where: { id: prefixOf("d-" + row.label) }, data: { currentVersionId: prefixOf("v-" + row.label) },
      });
    }
    await db.workspaceDocumentVersionScan.createMany({ data: rows.flatMap(row => row.state ? [{
      tenantId: row.tenantId, workspaceDocumentVersionId: prefixOf("v-" + row.label), state: row.state,
    }] : []) });
  }, 20000);

  afterAll(async () => { await db?.$disconnect(); await pool?.end(); });

  it("searches only active, allowed, clean current versions and bounds results", async () => {
    const scope = await createTargetDocumentScope(context);
    const names = await searchTargetDocumentOptions(scope, "Local fixture");
    expect(names.items).toHaveLength(20);
    expect(names.more).toBe(true);
    expect((await searchTargetDocumentOptions(scope, "fixture clean")).items).toEqual([
      { id: prefixOf("v-clean"), title: "Local fixture clean", version: 1 },
    ]);
    for (const name of ["pending", "missing", "infected", "private", "archived", "foreign"]) {
      expect((await searchTargetDocumentOptions(scope, "fixture " + name)).items).toEqual([]);
    }
  });

  it("pins one exact version with one audit and masks different goals, revoke and rescan", async () => {
    const scope = await createTargetDocumentScope(context);
    const versionId = prefixOf("v-clean");
    expect(await linkTargetDocumentVersion(scope, goal, versionId)).toBe(true);
    expect(await linkTargetDocumentVersion(scope, goal, versionId)).toBe(true);
    expect(await db.auditLog.count({ where: { tenantId: alpha, entityId: goal, action: "TARGET_DOCUMENT_LINKED" } })).toBe(1);
    const [schema] = await db.$queryRaw<Array<{ installed: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sce_dev_target'
        AND tgrelid = '"TargetDocumentReference"'::regclass) AS installed`;
    if (schema.installed) {
      const entries = await db.auditLog.findMany({
        where: {
          tenantId: alpha, entityType: "Target", entityId: goal,
          moduleKey: "development.lifecycle", action: "RELATION_INSERT",
        },
        select: { actorUserId: true, afterJson: true },
      });
      expect(entries).toEqual([{
        actorUserId: actorId, afterJson: expect.objectContaining({ source: "TargetDocumentReference" }),
      }]);
    }
    for (const name of ["pending", "missing", "infected", "private", "archived", "foreign"]) {
      expect(await linkTargetDocumentVersion(scope, goal, prefixOf("v-" + name))).toBe(false);
    }
    const { items } = await listTargetDocuments(scope, goal, 0);
    expect(items).toEqual([{ id: expect.any(String), title: "Local fixture clean", version: 1 }]);
    expect(await findTargetDownloadVersion(scope, goal, items[0].id)).toEqual({ id: versionId, documentId: prefixOf("d-clean") });
    expect(await findTargetDownloadVersion(scope, sibling, items[0].id)).toBeNull();

    const replacement = await db.workspaceDocumentVersion.create({ data: {
      tenantId: alpha, documentId: prefixOf("d-clean"), versionNumber: 2,
      filename: "fixture-next.txt", mimeType: "text/plain", sizeBytes: 1, storageKey: "disposable-fixture-placeholder",
    } });
    await db.workspaceDocument.update({
      where: { id: prefixOf("d-clean") }, data: { currentVersionId: replacement.id },
    });
    expect((await searchTargetDocumentOptions(scope, "fixture clean")).items).toHaveLength(0);
    expect((await findTargetDownloadVersion(scope, goal, items[0].id))?.id).toBe(versionId);

    const change = { workspaceDocumentVersionId: versionId };
    await db.workspaceDocumentVersionScan.update({ where: change, data: { state: "PENDING" } });
    expect((await listTargetDocuments(scope, goal, 0)).items).toHaveLength(0);
    expect(await findTargetDownloadVersion(scope, goal, items[0].id)).toBeNull();
    await db.workspaceDocumentVersionScan.update({ where: change, data: { state: "CLEAN" } });
    fixture.allowedIds = fixture.allowedIds.filter(id => id !== prefixOf("d-clean"));
    const withoutGrant = await createTargetDocumentScope(context);
    expect((await listTargetDocuments(withoutGrant, goal, 0)).items).toHaveLength(0);
    expect(await findTargetDownloadVersion(withoutGrant, goal, items[0].id)).toBeNull();
    expect(await db.targetDocumentReference.count({ where: { tenantId: alpha, targetId: goal } })).toBe(1);
  });

  it.each(["goal", "strategy"])("keeps links readable but immutable after closing the %s", async kind => {
    const targetId = prefixOf("archived-" + kind);
    const strategyId = prefixOf("strategy");
    const versionId = prefixOf("v-active-0");
    const scope = await createTargetDocumentScope(context);
    await db.target.create({ data: {
      id: targetId, tenantId: alpha, title: "Closing", status: kind === "strategy" ? "CANCELLED" : "ACTIVE",
    } });
    if (kind === "strategy") {
      await db.clubStrategy.create({ data: { id: strategyId, tenantId: alpha, lifecycle: "Aktiv" } });
      await db.clubStrategyFocusTarget.create({ data: { targetId, tenantId: alpha, clubStrategyId: strategyId } });
    }
    expect(await linkTargetDocumentVersion(scope, targetId, versionId)).toBe(true);
    const before = await listTargetDocuments(scope, targetId, 0);
    expect(before.items).toHaveLength(1);
    if (kind === "strategy") {
      await db.clubStrategy.update({ where: { id: strategyId }, data: { lifecycle: "Abgeschlossen" } });
    } else {
      await db.target.update({ where: { id: targetId }, data: { status: "COMPLETED" } });
    }

    const audit = { tenantId: alpha, entityId: targetId };
    const count = await db.auditLog.count({ where: audit });
    expect(await linkTargetDocumentVersion(scope, targetId, versionId)).toBe(false);
    expect(await linkTargetDocumentVersion(scope, targetId, prefixOf("v-active-1"))).toBe(false);
    expect(await db.auditLog.count({ where: audit })).toBe(count);
    expect(await listTargetDocuments(scope, targetId, 0)).toEqual(before);
    expect(await findTargetDownloadVersion(scope, targetId, before.items[0].id)).toMatchObject({ id: versionId });
    expect(await db.targetDocumentReference.count({ where: { tenantId: alpha, targetId } })).toBe(1);
  });

  it("rejects cross-tenant relations at the database boundary", async () => {
    for (const [targetId, workspaceDocumentVersionId] of [
      [goal, prefixOf("v-foreign")], [foreign, prefixOf("v-active-0")],
    ]) {
      await expect(db.targetDocumentReference.create({
        data: { tenantId: alpha, targetId, workspaceDocumentVersionId },
      })).rejects.toMatchObject({ code: "P2003" });
    }
  });
});
