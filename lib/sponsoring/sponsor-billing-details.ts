/** Sponsor master data only; does not initiate or reroute an invoice. */
export const SPONSOR_DETAIL_KEYS = ["websiteUrl", "invoiceAddress", "invoiceEmail"] as const;
export type SponsorDetailKey = (typeof SPONSOR_DETAIL_KEYS)[number];
export type SponsorDetails = Partial<Record<SponsorDetailKey, string | null>>;
export type SponsorDetailInput = Partial<Record<SponsorDetailKey, unknown>>;

export class SponsorDetailValidationError extends Error {}

export function normalizeSponsorDetails(input: SponsorDetailInput): SponsorDetails {
  const result: SponsorDetails = {};
  for (const key of SPONSOR_DETAIL_KEYS) {
    const raw = input[key];
    if (raw === undefined) continue;
    if (raw === null) { result[key] = null; continue; }
    if (typeof raw !== "string") throw new SponsorDetailValidationError("Ungültige Sponsorendaten.");
    const value = raw.trim();
    if (!value) { result[key] = null; continue; }
    if (key === "invoiceAddress") {
      if (value.length > 1000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) throw new SponsorDetailValidationError("Rechnungsadresse ist zu lang oder enthält ungültige Zeichen.");
      result[key] = value.replace(/\r\n?/g, "\n");
    } else if (key === "invoiceEmail") {
      if (value.length > 254 || /[\x00-\x1f\x7f]/.test(value) || !/^[^\s@<>(),;:\\"\[\]]+@[^\s@<>(),;:\\"\[\]]+\.[^\s@<>(),;:\\"\[\]]+$/.test(value)) throw new SponsorDetailValidationError("Bitte eine gültige Rechnungs-E-Mail eingeben.");
      result[key] = value;
    } else {
      try {
        const url = new URL(value);
        if (value.length > 2048 || /[\s\x00-\x1f\x7f]/.test(value) || !/^https?:\/\//i.test(value) || !["https:", "http:"].includes(url.protocol) || url.username || url.password || !url.hostname) throw new Error();
        result[key] = url.href;
      } catch {
        throw new SponsorDetailValidationError("Bitte eine gültige Website-Adresse (https:// oder http://) eingeben.");
      }
    }
  }
  return result;
}
