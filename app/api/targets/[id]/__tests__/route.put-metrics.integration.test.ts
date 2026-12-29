/**
 * Real transaction rollback and tenant boundaries. Disposable local PostgreSQL
 * only (explicit TEST_DATABASE_URL); no runtime database, messages or workers.
 */
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { canRunDbMutatingIntegrationTests } from "@/lib/test/safe-test-database";

const state = vi.hoisted(() => ({
  client: undefined as PrismaClient | undefined,
  access: vi.fn(),
  targetAccess: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() { return state.client; },
}));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: state.access }));
vi.mock("@/lib/visibility/visibility-guards", () => ({ requireTargetAccess: state.targetAccess }));

import { PUT } from "../route";

const run = canRunDbMutatingIntegrationTests() ? describe : describe.skip;
run("goal metric edit — real disposable transaction", () => {
  let db: PrismaClient;
  let pool: ReturnType<typeof createSafeTestPrismaClient>["pool"];
  const prefix = "synthetic-goal-" + randomUUID();
  const tenantId = prefix + "-a";
  const foreignTenantId = prefix + "-b";
  const userId = prefix + "-user";
  const targetId = prefix + "-goal";
  const foreignTargetId = prefix + "-foreign-goal";
  const metricId = prefix + "-metric";
  const foreignMetricId = prefix + "-foreign-metric";

  beforeAll(async () => {
    ({ prisma: db, pool } = createSafeTestPrismaClient());
    state.client = db;
    await db.tenant.createMany({ data: [tenantId, foreignTenantId].map(id => ({ id, key: id, name: "Synthetic club" })) });
    await db.user.create({ data: { id: userId, email: userId + "@example.invalid", firstName: "Synthetic", lastName: "Editor", passwordHash: "!", tenantId } });
    await db.target.createMany({ data: [
      { id: targetId, tenantId, title: "Before", description: "Synthetic old narrative" },
      { id: foreignTargetId, tenantId: foreignTenantId, title: "Foreign goal" },
    ] });
    await db.targetMetric.createMany({ data: [
      { id: metricId, targetId, label: "Before", targetValue: 10, currentValue: 2 },
      { id: foreignMetricId, targetId: foreignTargetId, label: "Foreign", targetValue: 10, currentValue: 7 },
    ] });
    state.access.mockResolvedValue({ ok: true, context: { tenantId, actor: { userId } } });
    state.targetAccess.mockResolvedValue({ ok: true });
  });

  afterAll(async () => {
    await db?.$disconnect();
    await pool?.end();
  });

  function save(body: unknown, id = targetId) {
    return PUT(new NextRequest("http://127.0.0.1/api/targets/" + id, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), { params: Promise.resolve({ id }) });
  }

  const metric = (id: string, currentValue: number) => ({ id, label: "Synthetic metric", targetValue: 10, currentValue });

  it("commits target, metrics and minimal audit together without touching another tenant's metric", async () => {
    const response = await save({ title: "After", description: "Synthetic new narrative", metrics: [metric(metricId, 4), metric(foreignMetricId, 5)] });
    expect(response.status).toBe(200);
    const goal = await db.target.findUniqueOrThrow({ where: { id: targetId }, include: { metrics: true } });
    expect(goal.title).toBe("After");
    expect(goal.metrics).toHaveLength(2);
    expect(goal.metrics.find(row => row.id === metricId)?.currentValue).toBe(4);
    expect(goal.metrics.some(row => row.id === foreignMetricId)).toBe(false);
    expect((await db.targetMetric.findUniqueOrThrow({ where: { id: foreignMetricId } })).currentValue).toBe(7);
    const audit = await db.auditLog.findFirstOrThrow({ where: { entityId: targetId, tenantId, moduleKey: "targets", action: "UPDATE" } });
    expect(audit.metadataJson).toMatchObject({ metricsReplaced: true, metricCount: 2 });
    expect(JSON.stringify(audit)).not.toContain("narrative");
  });

  it("rolls back the target and metric replacement when the audit FK rejects the actor", async () => {
    const before = await db.target.findUniqueOrThrow({ where: { id: targetId }, include: { metrics: { orderBy: { id: "asc" } } } });
    const auditCount = await db.auditLog.count({ where: { entityId: targetId } });
    state.access.mockResolvedValueOnce({ ok: true, context: { tenantId, actor: { userId: prefix + "-missing-user" } } });
    const response = await save({ title: "Must roll back", metrics: [] });
    expect(response.status).toBe(500);
    const after = await db.target.findUniqueOrThrow({ where: { id: targetId }, include: { metrics: { orderBy: { id: "asc" } } } });
    expect(after).toEqual(before);
    expect(await db.auditLog.count({ where: { entityId: targetId } })).toBe(auditCount);
  });

  it("preserves the foreign target even if an upstream row guard erroneously allows it", async () => {
    const history = () => db.auditLog.findMany({ where: { entityId: foreignTargetId }, orderBy: { id: "asc" } });
    const before = await history();
    const response = await save({ title: "Must not change" }, foreignTargetId);
    expect(response.status).toBe(404);
    expect((await db.target.findUniqueOrThrow({ where: { id: foreignTargetId } })).title).toBe("Foreign goal");
    expect(await history()).toEqual(before);
  });

  it("does not write a target denied by visibility", async () => {
    state.targetAccess.mockResolvedValueOnce({ ok: false, response: NextResponse.json({}, { status: 404 }) });
    const before = await db.target.findUniqueOrThrow({ where: { id: targetId } });
    expect((await save({ title: "Must not change", metrics: [] })).status).toBe(404);
    const after = await db.target.findUniqueOrThrow({ where: { id: targetId } });
    expect(after).toEqual(before);
  });
});
