"use server";

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { tenantAdminAssignment } from "@/lib/roles/tenant-admin-recovery";
import { usablePlatformSuperAdminWhere } from "@/lib/security/platform-superadmin";
import { prisma } from "@/lib/db/prisma";
import { productList } from "@/lib/finance/invoicing/pricing";
import { requireFinanceAdmin, requireFinanceView } from "@/lib/finance/finance-authorization";
import { requireSponsorApiManage } from "@/lib/sponsoring/sponsor-api-access";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";

export type SponsorPrice = { name: string; amountMinor: number };
export type SponsorPrices = { kind: "ready"; products: SponsorPrice[] } | { kind: "hidden" | "unavailable" };
const hidden = {kind:"hidden"} as const;
const unavailable = {kind:"unavailable"} as const;

/** Optional reference prices for staff already authorized for both domains.
 * No invoice command, issuer, tariffs, membership data, or catalogue mutation.
 * A price is a suggestion. Creating an engagement still follows changeDeal. */
export async function loadSponsorPricesAction(expectedTenant: unknown, sponsorId: unknown, expectedActor: unknown): Promise<SponsorPrices> {
  if (typeof sponsorId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(sponsorId) ||
      typeof expectedTenant !== "string" || !expectedTenant) return hidden;
  try {
    const access = await requireSponsorApiManage();
    if (!access.ok) return hidden;
    const {tenantId,tenantKey,session,authorization} = access.ctx;
    const user = session.user;
    if (!authorization.canManageSponsorData || !user?.id || expectedActor !== user.id || user.isImpersonating ||
        (user.effectiveUserId && user.effectiveUserId !== user.id) ||
        expectedTenant !== tenantId || user.activeTenantId !== tenantId) return hidden;
    const userId = user.id;
    return await prisma.$transaction(async tx => {
      const permissions = await readFreshRecordSources(tx, {tenantId,tenantKey,userId});
      if (!permissions) return hidden;
      const ctx = {tenantId,userId,permissionKeys:new Set([...permissions.tenant,...permissions.platform])};
      // Match the invoice service's two existing gates, even for read-only prices.
      try {
        requireFinanceView(ctx);
        requireFinanceAdmin(ctx);
      } catch { return hidden; }
      if (!permissions.tenant.includes(PERMISSIONS.SPONSORING_MANAGE)) {
        // Revalidate the existing admin fallback with exact unarchived roles.
        if (permissions.denied.has(PERMISSIONS.SPONSORING_MANAGE) ||
            !authorization.canDeleteSponsorData || !await tx.userRole.count({
          where:{userId,orgUnitId:null,scopeMode:null,user:{isActive:true},OR:[
            usablePlatformSuperAdminWhere,
            tenantAdminAssignment(tenantId,tenantKey),
          ]},
        })) return hidden;
      }
      const sponsor = await tx.sponsorOrganisation.findFirst({
        where:{tenantId,id:sponsorId,status:"ACTIVE"}, select:{id:true},
      });
      if (sponsor?.id !== sponsorId) return hidden;
      const profile = await tx.clubInvoiceProfile.findUnique({where:{tenantId},select:{products:true}});
      if (!profile) return hidden;
      const parsed = productList.safeParse(profile.products);
      if (!parsed.success) return unavailable;
      const products = parsed.data.filter(product => product.category === "Sponsoring")
        .map(({name,amountMinor}) => ({name,amountMinor}))
        .sort((a,b) => a.name.localeCompare(b.name,"de-CH",{numeric:true}));
      return {kind:"ready" as const, products};
    }, {isolationLevel:"RepeatableRead"});
  } catch {
    return unavailable;
  }
}
