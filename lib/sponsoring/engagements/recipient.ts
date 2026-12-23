import { completeSponsorBillingAddress, type StoredSponsorBillingAddress } from "../sponsor-billing-details";
import type { Contact } from "@/lib/finance/invoicing/model";

type Sponsor = StoredSponsorBillingAddress & {
  id: string; name: string; invoiceAddress?: string | null; invoiceEmail?: string | null; contacts: { email: string | null }[];
};
type Register = { address: unknown; email: string; customer: boolean; archived: boolean };
const string = (value: unknown) => typeof value === "string" ? value : "";
/** Never infer a structured address from free text or combine partial sources. */
export function sponsorInvoiceRecipient(sponsor: Sponsor, register?: Register): Contact {
  const dedicated = completeSponsorBillingAddress(sponsor);
  const saved = register?.customer && !register.archived ? register : undefined;
  const savedAddress = saved && typeof saved.address === "object" && saved.address !== null
    ? saved.address as Record<string, unknown> : undefined;
  const fallback = { street: string(savedAddress?.street), houseNumber:string(savedAddress?.houseNumber),
    postalCode:string(savedAddress?.postalCode), city:string(savedAddress?.city), countryCode:string(savedAddress?.countryCode)||"CH" };
  const direct = sponsor.invoiceEmail?.trim();
  const primary = sponsor.contacts.length === 1 ? sponsor.contacts[0].email?.trim() : undefined;
  // An explicit blank register email means PDF only, not a fallback to a general contact.
  const email = direct || (saved ? saved.email : primary) || "";
  return {
    key:"sponsor:"+sponsor.id, name:sponsor.name, ...(dedicated || fallback), email,
    billingAddressSource: dedicated ? "sponsor" : savedAddress ? "register" : "missing",
    billingEmailSource: direct ? "sponsor" : saved ? (saved.email ? "register" : "missing") : primary ? "contact" : "missing",
    billingLegacyAddress: !!sponsor.invoiceAddress && !dedicated,
  };
}
