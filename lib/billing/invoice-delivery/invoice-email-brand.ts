import { loadEmailBrand } from "@/lib/email/load-email-brand";
import { resolveTenantIdForBillingCustomer } from "../billing-communication/billing-communication-tenant";

export async function invoiceEmailBrand(customerId: string) {
  try {
    const brand = await loadEmailBrand(await resolveTenantIdForBillingCustomer(customerId));
    return { ...brand, crest: brand.crest ? new URL(brand.crest, brand.wordmark).href : null };
  } catch {
    // No unambiguous club link. Preserve the platform invoice header.
    return undefined;
  }
}
