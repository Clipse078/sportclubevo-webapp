import type { PrismaClient } from "@prisma/client";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { requireFinanceAdmin, requireFinanceView, hasFinancePermission } from "@/lib/finance/finance-authorization";
import { FinanceDomainError } from "@/lib/finance/errors";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";

export const familyOfferForbidden = () => new FinanceDomainError("FINANCE_FORBIDDEN", "Kein Zugriff auf die Familienbeitragsprüfung.", 403);

/** Share the same live exact-tenant authority across staff-only policy drafts
 * and contribution previews. The caller must pass the read/write transaction.
 * Neither guardian relationships nor stale session grants are authority. */
export async function requireFamilyOfferStaff(
  tx: Pick<PrismaClient, "tenantMembership" | "userRole" | "userPermissionOverride">,
  ctx: FinanceAuthContext,
  tenantKey: string,
): Promise<FinanceAuthContext> {
  if (!ctx.tenantId || !ctx.userId || !tenantKey?.trim()) throw familyOfferForbidden();
  const fresh = await readFreshRecordSources(tx, { tenantId: ctx.tenantId, tenantKey, userId: ctx.userId });
  if (!fresh) throw familyOfferForbidden();
  const effective: FinanceAuthContext = {
    tenantId: ctx.tenantId, userId: ctx.userId,
    permissionKeys: new Set([...fresh.platform, ...fresh.tenant].filter(key => !fresh.denied.has(key))),
    deniedPermissionKeys: fresh.denied,
  };
  requireFinanceView(effective);
  requireFinanceAdmin(effective);
  if (!hasFinancePermission(effective, PERMISSIONS.PEOPLE_VIEW)) throw familyOfferForbidden();
  return effective;
}
