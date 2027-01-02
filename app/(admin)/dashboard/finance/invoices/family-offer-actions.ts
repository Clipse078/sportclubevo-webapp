"use server";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { isOwnAccountMembershipActive, ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { prisma } from "@/lib/db/prisma";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import { hasFinancePermission } from "@/lib/finance/finance-authorization";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { parseFamilyOfferDraft } from "@/lib/finance/invoicing/family-offer-policy-draft";
import { reviewFamilyOffer } from "@/lib/finance/invoicing/household-offer-review-service";
import { readFamilyOfferContext } from "@/lib/finance/invoicing/family-offer-context";

const unavailable="Familienangebot nicht verfügbar. Saison, Tarifversion und Berechtigung prüfen.";

async function staff(expectedTenantId:string){
  // The browser value is only a stale-tab assertion; identity and actual
  // tenant come from the non-impersonated, freshly authorized server context.
  const access=await invoiceContext();
  if(access.ctx.tenantId!==expectedTenantId||![PERMISSIONS.FINANCE_VIEW,PERMISSIONS.FINANCE_ADMIN,PERMISSIONS.PEOPLE_VIEW].every(permission=>hasFinancePermission(access.ctx,permission)))throw Error(unavailable);
  const session=await getRequestAuthSession();
  const scope=ownAccountMembershipScope(session?.user ?? {});
  if(!scope || scope.userId!==access.ctx.userId || scope.tenantId!==expectedTenantId) throw Error(unavailable);

  if (!await isOwnAccountMembershipActive(prisma,scope)) throw Error(unavailable);
  return {...access,scope};
}

async function recheckStaff(original: Awaited<ReturnType<typeof staff>>, quote: boolean) {
  // A grant can be revoked while the same account and membership remain active.
  // Use the uncached action context outside the pricing snapshot.
  const current = await staff(original.scope.tenantId);
  if (current.scope.userId !== original.scope.userId ||
      current.scope.membershipId !== original.scope.membershipId ||
      current.tenant.key !== original.tenant.key) throw Error(unavailable);
  if (quote && hasFinancePermission(original.ctx, PERMISSIONS.TEAMS_VIEW) &&
      !hasFinancePermission(current.ctx, PERMISSIONS.TEAMS_VIEW)) throw Error(unavailable);
}

/** Metadata only on explicit opening. Never infer a season from its year;
 * an exact unambiguous key or name match is required for this rehearsal. */
export async function familyOfferReviewContext(expectedTenantId:string,seasonLabel:string){
  try{
    const access=await staff(expectedTenantId);
    const value=await readFamilyOfferContext(prisma,access.ctx,access.tenant.key,seasonLabel);
    await recheckStaff(access, false);
    return {ok:true as const,...value};
  }catch{return {ok:false as const,error:unavailable};}
}

/** Read-only staff rehearsal. No write or issue command is reachable. */
export async function previewCombinedFamilyOffers(expectedTenantId:string,input:unknown){
  try{
    const access=await staff(expectedTenantId);
    const draft=parseFamilyOfferDraft(input);
    const value=await reviewFamilyOffer(prisma,access.ctx,access.tenant.key,draft);
    await recheckStaff(access, true);
    return {ok:true as const,value};
  }catch{return {ok:false as const,error:unavailable};}
}
