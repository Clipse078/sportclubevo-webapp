import type { Prisma } from "@prisma/client";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { FinanceDomainError } from "@/lib/finance/errors";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { canIssueSponsorInvoiceHandoff, canReviewSponsorInvoiceHandoff } from "./sponsor-handoff-access";

export async function requireFreshSponsorInvoiceAccess(
  db: Pick<Prisma.TransactionClient, "tenantMembership" | "userRole" | "userPermissionOverride">,
  ctx: FinanceAuthContext,
  tenantKey: string,
  mode: "review" | "issue",
) {
  const fresh = await readFreshRecordSources(db, { tenantId: ctx.tenantId, tenantKey, userId: ctx.userId });
  if (fresh) {
    const effective = { ...ctx, permissionKeys: new Set([...fresh.platform, ...fresh.tenant].filter(key => !fresh.denied.has(key))), deniedPermissionKeys: fresh.denied };
    if ((mode === "issue" ? canIssueSponsorInvoiceHandoff : canReviewSponsorInvoiceHandoff)(effective)) return effective;
  }
  throw new FinanceDomainError("FINANCE_FORBIDDEN", "Kein Zugriff auf Sponsoring-Rechnungsanforderungen.", 403);
}
