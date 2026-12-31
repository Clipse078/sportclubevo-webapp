import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createFinanceCommitment } from "@/lib/finance/services/finance-commitment-service";
import {
  linkSupplierBillExternalReferenceToCommitment,
  listSupplierBillEvidenceForCommitment,
} from "@/lib/finance/services/finance-commitment-supplier-bill-evidence-service";
import { FINANCE_SUPPLIER_BILL_EVIDENCE_SCOPE } from "@/lib/finance/commitment/finance-supplier-bill-evidence-contract";
import {
  commitmentCtx,
  commitmentTenantB,
  commitmentYearId,
  createCommitmentMockStore,
  makeCommitmentMockDb,
} from "@/lib/finance/__tests__/finance-07b-commitment-mock-db";

describe("FIN-07E supplier bill evidence links (existing schema)", () => {
  it("links SUPPLIER_BILL row on obligation chain without lifecycle mutation", async () => {
    const store = createCommitmentMockStore();
    const db = makeCommitmentMockDb(store);
    const created = await createFinanceCommitment(db as never, commitmentCtx(), {
      financeYearId: commitmentYearId,
      title: "Pitch maintenance",
      amountMinor: 50_000,
      currency: "CHF",
      commitmentDate: "2026-04-01",
    });

    const { linkId } = await linkSupplierBillExternalReferenceToCommitment(
      db as never,
      commitmentCtx(),
      {
        commitmentId: created.id,
        externalReference: " INV-2026-0042 ",
      },
    );
    expect(linkId).toBeTruthy();
    expect(created.lifecycleStatus).toBe("DRAFT");

    const supplierLinks = store.financeEconomicEvidenceLink.filter(
      (l) => l.evidenceKind === "SUPPLIER_BILL",
    );
    expect(supplierLinks).toHaveLength(1);
    expect(supplierLinks[0]?.evidenceRefType).toBe(
      FINANCE_SUPPLIER_BILL_EVIDENCE_SCOPE.evidenceRefType,
    );
    expect(supplierLinks[0]?.evidenceRefId).toBe("INV-2026-0042");
    expect(supplierLinks[0]?.economicObligationKey).toBe(created.economicObligationKey);
    expect(store.auditLog.some((a) => a.action === "EVIDENCE_LINKED")).toBe(true);
  });

  it("lists links for commitment detail read model", async () => {
    const store = createCommitmentMockStore();
    const db = makeCommitmentMockDb(store);
    const created = await createFinanceCommitment(db as never, commitmentCtx(), {
      financeYearId: commitmentYearId,
      title: "Kits",
      amountMinor: 10_000,
      currency: "CHF",
      commitmentDate: "2026-05-01",
    });
    await linkSupplierBillExternalReferenceToCommitment(db as never, commitmentCtx(), {
      commitmentId: created.id,
      externalReference: "BEXIO-991",
    });
    const rows = await listSupplierBillEvidenceForCommitment(db as never, commitmentCtx(), created.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.externalReference).toBe("BEXIO-991");
  });

  it("denies link without manage permission", async () => {
    const store = createCommitmentMockStore();
    const db = makeCommitmentMockDb(store);
    const created = await createFinanceCommitment(db as never, commitmentCtx(), {
      financeYearId: commitmentYearId,
      title: "A",
      amountMinor: 100,
      currency: "CHF",
      commitmentDate: "2026-01-01",
    });
    await expect(
      linkSupplierBillExternalReferenceToCommitment(
        db as never,
        commitmentCtx({
          permissionKeys: new Set([PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_COMMITMENT_VIEW]),
        }),
        { commitmentId: created.id, externalReference: "X-1" },
      ),
    ).rejects.toMatchObject({ code: "FINANCE_FORBIDDEN" });
  });

  it("denies cross-tenant link and list", async () => {
    const store = createCommitmentMockStore();
    const db = makeCommitmentMockDb(store);
    const created = await createFinanceCommitment(db as never, commitmentCtx(), {
      financeYearId: commitmentYearId,
      title: "Tenant A",
      amountMinor: 100,
      currency: "CHF",
      commitmentDate: "2026-01-01",
    });
    await expect(
      linkSupplierBillExternalReferenceToCommitment(
        db as never,
        commitmentCtx({ tenantId: commitmentTenantB }),
        { commitmentId: created.id, externalReference: "X-tenant" },
      ),
    ).rejects.toMatchObject({ code: "FINANCE_NOT_FOUND" });
    await expect(
      listSupplierBillEvidenceForCommitment(
        db as never,
        commitmentCtx({ tenantId: commitmentTenantB }),
        created.id,
      ),
    ).rejects.toMatchObject({ code: "FINANCE_NOT_FOUND" });
  });

  it("denies direct reads and links before lookup when commitment view is denied", async () => {
    const store = createCommitmentMockStore();
    const db = makeCommitmentMockDb(store);
    const ctx = commitmentCtx({ deniedPermissionKeys: new Set([PERMISSIONS.FINANCE_COMMITMENT_VIEW]) });
    await expect(listSupplierBillEvidenceForCommitment(db as never, ctx, "missing")).rejects.toMatchObject({ code: "FINANCE_FORBIDDEN" });
    await expect(linkSupplierBillExternalReferenceToCommitment(db as never, ctx, { commitmentId: "missing", externalReference: "X" })).rejects.toMatchObject({ code: "FINANCE_FORBIDDEN" });
    expect(store.financeEconomicEvidenceLink).toHaveLength(0);
  });

  it("uses the same serializable transaction for commitment lookup, evidence and audit", async () => {
    const store = createCommitmentMockStore();
    const tx = makeCommitmentMockDb(store);
    const created = await createFinanceCommitment(tx as never, commitmentCtx(), { financeYearId: commitmentYearId, title: "Atomic bill", amountMinor: 100, currency: "CHF", commitmentDate: "2026-01-01" });
    const rejectOutside = async () => { throw new Error("outside transaction"); };
    let isolation: unknown;
    const db = { ...tx, financeCommitment: { ...tx.financeCommitment, findFirst: rejectOutside }, financeEconomicEvidenceLink: { ...tx.financeEconomicEvidenceLink, create: rejectOutside }, auditLog: { create: rejectOutside }, $transaction: async (fn: (client: typeof tx) => Promise<unknown>, options: { isolationLevel: string }) => { isolation = options.isolationLevel; return fn(tx); } };
    await linkSupplierBillExternalReferenceToCommitment(db as never, commitmentCtx(), { commitmentId: created.id, externalReference: "ATOMIC-1" });
    expect(isolation).toBe("Serializable");
    expect(store.financeEconomicEvidenceLink.some(row => row.evidenceRefId === "ATOMIC-1")).toBe(true);
    expect(store.auditLog.some(row => row.action === "EVIDENCE_LINKED")).toBe(true);
  });

  it("returns a conflict instead of replaying a serialization failure", async () => {
    const store = createCommitmentMockStore();
    const db = { ...makeCommitmentMockDb(store), $transaction: async () => { throw Object.assign(new Error("serialization"), { code: "P2034" }); } };
    await expect(linkSupplierBillExternalReferenceToCommitment(db as never, commitmentCtx(), { commitmentId: "c", externalReference: "X" })).rejects.toMatchObject({ code: "FINANCE_COMMITMENT_INVALID_STATE", status: 409 });
    expect(store.financeEconomicEvidenceLink).toHaveLength(0);
  });

  it("rejects duplicate tenant-wide supplier bill reference", async () => {
    const store = createCommitmentMockStore();
    const db = makeCommitmentMockDb(store);
    const dbWithDuplicate = {
      ...db,
      financeEconomicEvidenceLink: {
        ...db.financeEconomicEvidenceLink,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const existing = store.financeEconomicEvidenceLink.find(
            (l) =>
              l.tenantId === data.tenantId &&
              l.evidenceKind === data.evidenceKind &&
              l.evidenceRefType === data.evidenceRefType &&
              l.evidenceRefId === data.evidenceRefId,
          );
          if (existing) {
            const err = new Error("duplicate") as Error & { code: string };
            err.code = "P2002";
            throw err;
          }
          return db.financeEconomicEvidenceLink.create({ data });
        },
      },
    };
    // Apply the duplicate constraint inside the transaction, not only to the root client.
    const transactionalDb = { ...dbWithDuplicate, $transaction: async (fn: (tx: typeof dbWithDuplicate) => Promise<unknown>) => fn(dbWithDuplicate) };
    const created = await createFinanceCommitment(transactionalDb as never, commitmentCtx(), {
      financeYearId: commitmentYearId,
      title: "First",
      amountMinor: 100,
      currency: "CHF",
      commitmentDate: "2026-01-01",
    });
    await linkSupplierBillExternalReferenceToCommitment(transactionalDb as never, commitmentCtx(), {
      commitmentId: created.id,
      externalReference: "DUP-1",
    });
    const second = await createFinanceCommitment(transactionalDb as never, commitmentCtx(), {
      financeYearId: commitmentYearId,
      title: "Second",
      amountMinor: 200,
      currency: "CHF",
      commitmentDate: "2026-02-01",
    });
    await expect(
      linkSupplierBillExternalReferenceToCommitment(transactionalDb as never, commitmentCtx(), {
        commitmentId: second.id,
        externalReference: "DUP-1",
      }),
    ).rejects.toMatchObject({ code: "FINANCE_SUPPLIER_BILL_ALREADY_LINKED", status: 409 });
  });
});
