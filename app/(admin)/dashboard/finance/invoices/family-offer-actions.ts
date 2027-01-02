"use server";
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
  return access;
}

/** Metadata only on explicit opening. Never infer a season from its year;
 * an exact unambiguous key or name match is required for this rehearsal. */
export async function familyOfferReviewContext(expectedTenantId:string,seasonLabel:string){
  try{
    const {ctx,tenant}=await staff(expectedTenantId);
    const value=await readFamilyOfferContext(prisma,ctx,tenant.key,seasonLabel);
    return {ok:true as const,...value};
  }catch{return {ok:false as const,error:unavailable};}
}

/** Read-only staff rehearsal. No write or issue command is reachable. */
export async function previewCombinedFamilyOffers(expectedTenantId:string,input:unknown){
  try{
    const {ctx,tenant}=await staff(expectedTenantId);
    const draft=parseFamilyOfferDraft(input);
    const value=await reviewFamilyOffer(prisma,ctx,tenant.key,draft);
    return {ok:true as const,value};
  }catch{return {ok:false as const,error:unavailable};}
}
