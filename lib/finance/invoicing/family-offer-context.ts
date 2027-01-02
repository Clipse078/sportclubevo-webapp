import type { PrismaClient } from "@prisma/client";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { requireFamilyOfferStaff, familyOfferForbidden } from "./family-offer-access";

export async function readFamilyOfferContext(
  db: Pick<PrismaClient, "$transaction">, ctx: FinanceAuthContext, tenantKey: string, label: string,
) {
  if (typeof label !== "string" || !label.trim() || label.length > 100) throw familyOfferForbidden();
  return db.$transaction(async tx => {
    const { tenantId } = await requireFamilyOfferStaff(tx, ctx, tenantKey);
    const [profile, seasons] = await Promise.all([
      tx.clubInvoiceProfile.findUnique({ where: { tenantId }, select: { updatedAt: true } }),
      tx.season.findMany({ where: { isActive: true, OR: [{ key: label }, { name: label }] },
        select: { key: true }, take: 2 }),
    ]);
    if (!profile || seasons.length !== 1) throw familyOfferForbidden();
    return { season: seasons[0].key, tariffUpdatedAt: profile.updatedAt.toISOString() };
  }, { isolationLevel: "RepeatableRead" });
}
