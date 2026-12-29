/**
 * Regression: PUT /api/targets/[id] must persist Kennzahlen (TargetForm edit flow).
 */
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  requireStrategicApiContext: vi.fn(),
  requireTargetAccess: vi.fn(),
  targetUpdate: vi.fn(),
  targetDelete: vi.fn(),
  targetFind: vi.fn(),
  auditCreate: vi.fn(),
  transaction: vi.fn(),
  syncTargetMetricsForTarget: vi.fn(),
  logAuditEvent: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));

vi.mock("@/lib/permissions/require-strategic-api-context", () => ({
  requireStrategicApiContext: mocks.requireStrategicApiContext,
}));

vi.mock("@/lib/visibility/visibility-guards", () => ({
  requireTargetAccess: mocks.requireTargetAccess,
}));

vi.mock("@/lib/targets/target-metric-sync", () => ({
  syncTargetMetricsForTarget: mocks.syncTargetMetricsForTarget,
}));

vi.mock("@/lib/audit/audit-log", () => ({
  logAuditEvent: mocks.logAuditEvent,
}));

// Deliberately expose no global mutation methods. Every goal, metric and audit
// write must run on the same transaction client, never the top-level Prisma.
const tx = {
  $queryRaw: vi.fn(),
  target: { deleteMany: mocks.targetDelete, findUniqueOrThrow: mocks.targetFind, findFirst: mocks.targetFind, update: mocks.targetUpdate },
  auditLog: { create: mocks.auditCreate },
};
vi.mock("@/lib/db/prisma", () => ({
  prisma: { $transaction: mocks.transaction },
}));

import { PUT, PATCH, DELETE } from "../route";

const TARGET_ID = "target-test-ziel-1";

function makePutRequest(body: unknown) {
  return new NextRequest(`http://localhost/api/targets/${TARGET_ID}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PUT /api/targets/[id] metrics persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireStrategicApiContext.mockResolvedValue({
      ok: true,
      context: { actor: { userId: "user-1" }, tenantId: "tenant-1" },
    });
    mocks.requireTargetAccess.mockResolvedValue({
      ok: true,
      entity: { id: TARGET_ID, title: "TEST Ziel 1", reviewStage: "DRAFT" },
    });
    mocks.transaction.mockImplementation(async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx));
    mocks.targetFind.mockResolvedValue({ id: TARGET_ID, title: "TEST Ziel 1", description: "previous private narrative" });
    mocks.targetUpdate.mockResolvedValue({ id: TARGET_ID, title: "TEST Ziel 1", description: "new private narrative" });
    mocks.auditCreate.mockResolvedValue({});
    mocks.syncTargetMetricsForTarget.mockResolvedValue(undefined);
  });

  it("syncs Kennzahlen from the PO save payload", async () => {
    const body = {
      title: "TEST Ziel 1",
      metrics: [
        {
          label: "Test Kennzahl II",
          type: "PERCENTAGE",
          direction: "INCREASE",
          targetValue: 5,
          currentValue: 7,
          sortOrder: 0,
        },
      ],
    };

    const res = await PUT(makePutRequest(body), {
      params: Promise.resolve({ id: TARGET_ID }),
    });

    expect(res.status).toBe(200);
    expect(mocks.syncTargetMetricsForTarget).toHaveBeenCalledWith(
      tx,
      TARGET_ID,
      [
        expect.objectContaining({
          label: "Test Kennzahl II",
          targetValue: 5,
          currentValue: 7,
        }),
      ],
    );
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
    expect(mocks.targetFind).toHaveBeenCalledWith(expect.objectContaining({ where: { id: TARGET_ID, tenantId: "tenant-1" } }));
    expect(mocks.targetUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: TARGET_ID, tenantId: "tenant-1" } }));
    expect(mocks.auditCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      tenantId: "tenant-1", actorUserId: "user-1", entityId: TARGET_ID,
      afterJson: expect.objectContaining({ description: "changed" }),
      metadataJson: expect.objectContaining({ metricsReplaced: true, metricCount: 1 }),
    }) });
    expect(JSON.stringify(mocks.auditCreate.mock.calls)).not.toContain("private narrative");
    expect(mocks.syncTargetMetricsForTarget.mock.invocationCallOrder[0]).toBeLessThan(mocks.auditCreate.mock.invocationCallOrder[0]);
  });

  it("returns validation errors for blank Kennzahl values", async () => {
    const res = await PUT(
      makePutRequest({
        title: "TEST Ziel 1",
        metrics: [
          {
            label: "Test Kennzahl II",
            targetValue: "",
            currentValue: 7,
          },
        ],
      }),
      { params: Promise.resolve({ id: TARGET_ID }) },
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Zielwert ist erforderlich");
    expect(mocks.syncTargetMetricsForTarget).not.toHaveBeenCalled();
    expect(mocks.targetUpdate).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects full edits and deletion of a completed goal", async () => {
    mocks.targetFind.mockResolvedValueOnce({ id: TARGET_ID, status: "COMPLETED" });
    const args = { params: Promise.resolve({ id: TARGET_ID }) };
    expect((await PUT(makePutRequest({ status: "ACTIVE" }), args)).status).toBe(409);
    mocks.targetDelete.mockResolvedValueOnce({ count: 0 });
    expect((await DELETE(makePutRequest({}), args)).status).toBe(409);
    expect(mocks.targetDelete).toHaveBeenCalledWith({
      where: { id: TARGET_ID, tenantId: "tenant-1", status: { not: "COMPLETED" } },
    });
    expect(mocks.targetUpdate).not.toHaveBeenCalled();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });

  it("rejects the delete transaction if history cannot be persisted", async () => {
    mocks.targetDelete.mockResolvedValueOnce({ count: 1 });
    mocks.auditCreate.mockRejectedValueOnce(new Error("audit failed"));
    const response = await DELETE(makePutRequest({}), { params: Promise.resolve({ id: TARGET_ID }) });
    expect(response.status).toBe(500);
    await expect(mocks.transaction.mock.results[0]?.value).rejects.toThrow("audit failed");
  });

  it("skips metric sync when metrics are omitted", async () => {
    const res = await PUT(
      makePutRequest({ title: "TEST Ziel 1" }),
      { params: Promise.resolve({ id: TARGET_ID }) },
    );

    expect(res.status).toBe(200);
    expect(mocks.syncTargetMetricsForTarget).not.toHaveBeenCalled();
    expect(mocks.auditCreate).toHaveBeenCalledTimes(1);
    const data = mocks.targetUpdate.mock.calls[0]?.[0].data;
    for (const key of ["description", "periodLabel", "moduleKey", "sportCategory", "ageGroupHint"]) {
      expect(data[key]).toBeUndefined();
    }
  });

  it("replaces with an empty metric set explicitly", async () => {
    const res = await PUT(makePutRequest({ metrics: [] }), { params: Promise.resolve({ id: TARGET_ID }) });
    expect(res.status).toBe(200);
    expect(mocks.syncTargetMetricsForTarget).toHaveBeenCalledWith(tx, TARGET_ID, []);
  });

  it("rejects the transaction before audit if metrics fail", async () => {
    mocks.syncTargetMetricsForTarget.mockRejectedValueOnce(new Error("metric write failed"));
    const res = await PUT(makePutRequest({ metrics: [] }), { params: Promise.resolve({ id: TARGET_ID }) });
    expect(res.status).toBe(500);
    expect(mocks.targetUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.auditCreate).not.toHaveBeenCalled();
    await expect(mocks.transaction.mock.results[0]!.value).rejects.toThrow("metric write failed");
  });

  it("rejects the same transaction if the audit fails after the metric write", async () => {
    mocks.auditCreate.mockRejectedValueOnce(new Error("audit write failed"));
    const res = await PUT(makePutRequest({ metrics: [] }), { params: Promise.resolve({ id: TARGET_ID }) });
    expect(res.status).toBe(500);
    expect(mocks.syncTargetMetricsForTarget).toHaveBeenCalledWith(tx, TARGET_ID, []);
    await expect(mocks.transaction.mock.results[0]!.value).rejects.toThrow("audit write failed");
  });

  it("does not open a transaction for a masked or denied target", async () => {
    mocks.requireTargetAccess.mockResolvedValueOnce({ ok: false, response: NextResponse.json({}, { status: 404 }) });
    const res = await PUT(makePutRequest({ metrics: [] }), { params: Promise.resolve({ id: TARGET_ID }) });
    expect(res.status).toBe(404);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
describe("PATCH /api/targets/[id] inline field edits", () => {
  const patch = (body: unknown) => PATCH(new NextRequest("http://localhost/api/targets/" + TARGET_ID, {
    method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify(body),
  }), {params: Promise.resolve({id:TARGET_ID})});

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth.mockResolvedValue({user:{id:"user-1",isImpersonating:false}});
    mocks.requireStrategicApiContext.mockResolvedValue({ok:true,context:{actor:{userId:"user-1"},tenantId:"tenant-1"}});
    mocks.requireTargetAccess.mockResolvedValue({ok:true,entity:{id:TARGET_ID}});
    mocks.transaction.mockImplementation(async operation=>operation(tx));
    mocks.targetFind.mockResolvedValue({id:TARGET_ID,title:"Ziel",status:"ACTIVE",description:"old private text"});
    mocks.targetUpdate.mockImplementation(async ({data})=>({...data,id:TARGET_ID}));
    mocks.auditCreate.mockResolvedValue({});
  });

  it("changes just the authorized field in its tenant, with redacted audit", async () => {
    const response = await patch({field:"description",before:"old private text",value:"new private text"});
    expect(response.status).toBe(200);
    expect(mocks.targetUpdate).toHaveBeenCalledWith(expect.objectContaining({where:{id:TARGET_ID,tenantId:"tenant-1"},data:{description:"new private text"}}));
    expect(mocks.syncTargetMetricsForTarget).not.toHaveBeenCalled();
    expect(JSON.stringify(mocks.auditCreate.mock.calls)).not.toContain("private text");
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
  });
  it("rejects an inline reopen without a documented reason", async () => {
    mocks.targetFind.mockResolvedValueOnce({ id: TARGET_ID, status: "COMPLETED" });
    expect((await patch({ field: "status", before: "COMPLETED", value: "ACTIVE" })).status).toBe(409);
    expect(mocks.targetUpdate).not.toHaveBeenCalled();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });
  it("rejects stale data without writes", async () => {
    expect((await patch({field:"description",before:"stale",value:"new"})).status).toBe(409);
    expect(mocks.targetUpdate).not.toHaveBeenCalled();
  });
  it("rejects unrelated field edits before transaction", async () => {
    expect((await patch({field:"tenantId",before:"tenant-1",value:"tenant-2"})).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("blocks impersonating and denied actors", async () => {
    mocks.auth.mockResolvedValueOnce({user:{id:"user-1",isImpersonating:true}});
    expect((await patch({field:"title",before:"Ziel",value:"Neu"})).status).toBe(403);
    mocks.requireTargetAccess.mockResolvedValueOnce({ok:false,response:NextResponse.json({error:"Forbidden"},{status:403})});
    expect((await patch({field:"title",before:"Ziel",value:"Neu"})).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("does not signal success on an audit failure", async () => {
    mocks.auditCreate.mockRejectedValueOnce(new Error("audit failed"));
    expect((await patch({field:"title",before:"Ziel",value:"Neu"})).status).toBe(500);
  });
});
