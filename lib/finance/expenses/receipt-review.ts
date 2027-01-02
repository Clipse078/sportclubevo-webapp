import { canReadWorkspaceDocument } from "@/lib/workspace/document-access";
import { cleanDevelopmentReferenceVersionWhere } from "@/lib/workspace/reference/clean-reference-version";
import type { Prisma, PrismaClient } from "@prisma/client";
import { canApproveFinanceCommitments } from "@/lib/finance/commitment/finance-commitment-authorization";
import { requireFinanceAdmin, requireFinanceView, type FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { isOwnAccountMembershipActive, ownAccountActiveMembershipWhere, ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";

type ReviewTx = Pick<Prisma.TransactionClient, "tenantMembership" | "userRole" | "userPermissionOverride" |
  "workspaceDocumentVersion" | "clubFinanceParty" | "financeCostCenter" | "clubSupplierBill">;

/** Internal server projection only. The caller must verify the immutable
 * document version, claimant, payee, team/event allocation and any linked
 * register ID independently. Free-text evidence alone cannot prove a link.
 * Never pass a request body here or expose register status to the claimant.
 * Recheck all grants and evidence at mutation time. No approval or payment side effects. */
export type VerifiedExpenseReceipt = {
  tenantId: string;
  claimantUserId: string;
  receiptDocumentId: string;
  receiptVersionId: string;
  partyId: string;
  partyVersion: number;
  linkedBillId: string | null;
  costCenterId: string;
  number: string;
  currency: "CHF" | "EUR";
  amountMinor: number;
};

const unavailable = () => new Error("Spesenbeleg nicht verfügbar.");
const identifier = (value: unknown) => typeof value === "string" && /^[\w-]{1,120}$/.test(value);

function calendarDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10) === value;
}

export async function reviewExpenseReceipt(
  db: Pick<PrismaClient, "$transaction" | "tenantMembership">,
  sessionUser: Parameters<typeof ownAccountMembershipScope>[0],
  receipt: VerifiedExpenseReceipt,
) {
  const actor = ownAccountMembershipScope(sessionUser);
  if (!actor || actor.userId === receipt.claimantUserId ||
      (receipt.linkedBillId !== null && !identifier(receipt.linkedBillId))) throw unavailable();
  const { tenantId, userId } = actor;
  if (!tenantId || !userId || !actor.membershipId || receipt.tenantId !== tenantId ||
      ![receipt.partyId, receipt.receiptDocumentId, receipt.claimantUserId, receipt.costCenterId, receipt.receiptVersionId].every(identifier) ||
      !Number.isSafeInteger(receipt.partyVersion) || receipt.partyVersion < 1 ||
      !Number.isSafeInteger(receipt.amountMinor) || receipt.amountMinor < 1 || receipt.amountMinor > 99_999_999 ||
      !["CHF","EUR"].includes(receipt.currency) || typeof receipt.number !== "string" ||
      !/^[^\u0000-\u001f\u007f]{1,120}$/.test(receipt.number) || !receipt.number.trim()) throw unavailable();

  const { result, permissionKeys } = await db.$transaction(async tx => {
    const membership = await tx.tenantMembership.findFirst({
      where: ownAccountActiveMembershipWhere(actor), select: { tenant: { select: { key: true } } },
    });
    if (!membership) throw unavailable();
    const fresh = await readFreshRecordSources(tx, { tenantId, tenantKey: membership.tenant.key, userId });
    if (!fresh) throw unavailable();
    const ctx: FinanceAuthContext = { tenantId, userId, permissionKeys: new Set(fresh.tenant),
      deniedPermissionKeys: fresh.denied };
    requireFinanceView(ctx);
    requireFinanceAdmin(ctx);

    const version = await tx.workspaceDocumentVersion.findFirst({
      where: {
        ...cleanDevelopmentReferenceVersionWhere(tenantId),
        id: receipt.receiptVersionId, documentId: receipt.receiptDocumentId, status: "CURRENT",
        currentForDocument: { is: { tenantId, id: receipt.receiptDocumentId } },
      },
      select: { id: true },
    });
    if (!version) throw unavailable();
    return {
      result: await readRegister(tx, ctx, receipt),
      permissionKeys: fresh.tenant.filter(key => !fresh.denied.has(key)),
    };
  }, { isolationLevel: "RepeatableRead" });

  // The canonical Workspace actor/ACL resolver owns its reads. Run it
  // outside the register transaction and withhold even status on denial.
  if (!await canReadWorkspaceDocument({ tenantId, userId, permissionKeys }, receipt.receiptDocumentId)) {
    throw unavailable();
  }
  // A repeatable snapshot cannot see a membership replaced during the read.
  if (!await isOwnAccountMembershipActive(db, actor)) throw unavailable();
  return result;
}

async function readRegister(tx: ReviewTx, ctx: FinanceAuthContext, receipt: VerifiedExpenseReceipt) {
  const { tenantId, userId } = ctx;
  const party = await tx.clubFinanceParty.findFirst({
    where: { tenantId, id: receipt.partyId, version: receipt.partyVersion, supplier: true, archived: false },
    select: { id: true },
  });
  const center = await tx.financeCostCenter.findFirst({
    where: { tenantId, id: receipt.costCenterId, lifecycle: "ACTIVE", archivedAt: null },
    select: { id: true },
  });
  if (!party || !center) throw unavailable();

  // Same number normalization as register.ts. The document binding is
  // independent of the supplier so a changed payee cannot reuse a receipt.
  const normalized = receipt.number.normalize("NFKC").toLowerCase().replace(/\s/g, "");
  const evidence = "expense-version:" + receipt.receiptVersionId;
  // A replacement scan is still the same receipt. An earlier marker can
  // only put the claim on hold, never authenticate a link or grant access.
  // Read IDs only in the already scoped document's register snapshot.
  const versions = await tx.workspaceDocumentVersion.findMany({
    where: { tenantId, documentId: receipt.receiptDocumentId },
    select: { id: true },
  });
  const markers = versions.map(version => "expense-version:" + version.id);
  if (!markers.includes(evidence)) throw unavailable();
  const bills = await tx.clubSupplierBill.findMany({
    where: { tenantId, OR: [{ partyId: party.id, normalized }, { evidence: { in: markers } },
      ...(receipt.linkedBillId ? [{ id: receipt.linkedBillId }] : [])] },
    select: { id: true, partyId: true, normalized: true, evidence: true, currency: true, amountMinor: true,
      status: true, createdBy: true, approvedBy: true, approvedAt: true, paidOn: true, closedAt: true, closedBy: true, issuedOn: true },
    take: 2,
  });
  const hold = { stage: "REVIEW_REQUIRED", separateReviewer: false } as const;
  if (!bills.length && !receipt.linkedBillId) return { stage: "UNLINKED", separateReviewer: false } as const;
  const bill = bills[0];
  if (bills.length !== 1 || bill.id !== receipt.linkedBillId || bill.partyId !== party.id || bill.normalized !== normalized ||
      bill.evidence !== evidence || bill.currency !== receipt.currency || bill.amountMinor !== receipt.amountMinor ||
      !identifier(bill.createdBy) || !calendarDay(bill.issuedOn)) return hold;
  if (bill.status === "PENDING") {
    if (bill.approvedBy || bill.approvedAt || bill.paidOn || bill.closedAt || bill.closedBy) return hold;
    return { stage: "AWAITING_APPROVAL", separateReviewer: canApproveFinanceCommitments(ctx) &&
      userId !== bill.createdBy } as const;
  }
  if (!identifier(bill.approvedBy) || !bill.approvedAt || !Number.isFinite(+bill.approvedAt) ||
      bill.approvedBy === receipt.claimantUserId ||
      bill.approvedBy === bill.createdBy) return hold;
  if (bill.status === "APPROVED" && !bill.paidOn && !bill.closedAt && !bill.closedBy) {
    return { stage: "APPROVED", separateReviewer: false } as const;
  }
  // A manual paid mark is not bank evidence. No payment command is exposed.
  if (bill.status === "PAID" && bill.paidOn && bill.closedAt && identifier(bill.closedBy) &&
      Number.isFinite(+bill.closedAt) && +bill.closedAt >= +bill.approvedAt &&
      calendarDay(bill.paidOn) && bill.paidOn >= bill.issuedOn) {
    return { stage: "PAYMENT_RECORDED_UNRECONCILED", separateReviewer: false } as const;
  }
  return hold;
}
