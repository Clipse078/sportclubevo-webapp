/** Sponsor master data only; does not initiate or reroute an invoice. */
export const SPONSOR_COMPANY_DETAIL_KEYS = ["companyStreet", "companyPostalCode", "companyCity", "companyCountry", "companyPhone", "companyEmail"] as const;
export type SponsorCompanyDetailKey = (typeof SPONSOR_COMPANY_DETAIL_KEYS)[number];
export const SPONSOR_COMPANY_FORM_KEYS = ["websiteUrl", ...SPONSOR_COMPANY_DETAIL_KEYS] as const;
export type SponsorCompanyFormValues = Record<(typeof SPONSOR_COMPANY_FORM_KEYS)[number], string>;
export const SPONSOR_COMPANY_DETAIL_SELECT = { companyStreet: true, companyPostalCode: true, companyCity: true, companyCountry: true, companyPhone: true, companyEmail: true } as const;
export function readSponsorCompanyFields(value: Partial<Record<(typeof SPONSOR_COMPANY_FORM_KEYS)[number], string | null>>): SponsorCompanyFormValues {
  return Object.fromEntries(SPONSOR_COMPANY_FORM_KEYS.map(key => [key, value[key] ?? ""])) as SponsorCompanyFormValues;
}
export const SPONSOR_DETAIL_KEYS = [...SPONSOR_COMPANY_FORM_KEYS, "invoiceAddress", "invoiceEmail"] as const;
export type SponsorDetailKey = (typeof SPONSOR_DETAIL_KEYS)[number];
export const SPONSOR_COMPANY_ADDRESS_KEYS = ["companyStreet", "companyPostalCode", "companyCity", "companyCountry"] as const;
export type SponsorCompanyAddressValues = Partial<Record<(typeof SPONSOR_COMPANY_ADDRESS_KEYS)[number], string | null>>;
export type SponsorDetails = Partial<Record<SponsorDetailKey, string | null>> & StoredSponsorBillingAddress & { invoiceAddressSameAsCompany?: boolean };
export type SponsorDetailInput = Partial<Record<SponsorDetailKey, unknown>> & { invoiceBillingAddress?: unknown; invoiceAddressSameAsCompany?: unknown };

export class SponsorDetailValidationError extends Error {}

export function normalizeSponsorDetails(input: SponsorDetailInput, existing: SponsorDetails = {}): SponsorDetails {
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
    } else if (key === "invoiceEmail" || key === "companyEmail") {
      if (value.length > 254 || /[\x00-\x1f\x7f]/.test(value) || !/^[^\s@<>(),;:\\"\[\]]+@[^\s@<>(),;:\\"\[\]]+\.[^\s@<>(),;:\\"\[\]]+$/.test(value)) throw new SponsorDetailValidationError(key === "invoiceEmail" ? "Bitte eine gültige Rechnungs-E-Mail eingeben." : "Bitte eine gültige Firmen-E-Mail eingeben.");
      result[key] = value;
    } else if (key !== "websiteUrl") {
      // General company data supports international formats and partial addresses;
      // QR-specific restrictions remain exclusively in normalizeStructuredBillingAddress.
      const limits = { companyStreet: 240, companyPostalCode: 24, companyCity: 120, companyCountry: 80, companyPhone: 64 } as const;
      if (value.length > limits[key] || /[\x00-\x1f\x7f]/.test(value)) throw new SponsorDetailValidationError("Firmenkontaktdaten sind zu lang oder enthalten ungültige Zeichen.");
      if (key === "companyPhone" && (!/[0-9]/.test(value) || !/^[+0-9(). /-]+(?:\s*(?:x|ext\.?|#)\s*[0-9]+)?$/i.test(value))) {
        throw new SponsorDetailValidationError("Bitte eine gültige Firmentelefonnummer eingeben.");
      }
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
  if (input.invoiceAddressSameAsCompany !== undefined) {
    if (typeof input.invoiceAddressSameAsCompany !== "boolean") throw new SponsorDetailValidationError("Ungültige Einstellung für die Rechnungsadresse.");
    result.invoiceAddressSameAsCompany = input.invoiceAddressSameAsCompany;
  }
  const linked = result.invoiceAddressSameAsCompany ?? existing.invoiceAddressSameAsCompany ?? false;
  if (linked) {
    if (input.invoiceBillingAddress !== undefined) throw new SponsorDetailValidationError("Verknüpfte Rechnungsadresse bitte über die Firmenadresse ändern.");
    if (result.invoiceAddressSameAsCompany === true || SPONSOR_COMPANY_ADDRESS_KEYS.some(key => key in result)) {
      Object.assign(result, structuredColumns(deriveSponsorBillingAddress({...existing, ...result})));
    }
  } else if (input.invoiceBillingAddress !== undefined) {
    Object.assign(result, structuredColumns(normalizeStructuredBillingAddress(input.invoiceBillingAddress)));
  }
  return result;
}

// Canonical structured billing address. No automatic parsing of unstructured legacy addresses.
export type SponsorBillingAddress = { street: string; houseNumber: string; postalCode: string; city: string; countryCode: string };
export const EMPTY_SPONSOR_BILLING_ADDRESS: SponsorBillingAddress = { street: "", houseNumber: "", postalCode: "", city: "", countryCode: "" };
export type StoredSponsorBillingAddress = { invoiceStreet?: string | null; invoiceHouseNumber?: string | null; invoicePostalCode?: string | null; invoiceCity?: string | null; invoiceCountryCode?: string | null };
export const SPONSOR_BILLING_ADDRESS_SELECT = { invoiceStreet: true, invoiceHouseNumber: true, invoicePostalCode: true, invoiceCity: true, invoiceCountryCode: true } as const;
const fieldLimits = { street: 38, houseNumber: 8, postalCode: 10, city: 30, countryCode: 2 } as const;
const addressKeys = Object.keys(fieldLimits) as (keyof SponsorBillingAddress)[];
const cleanText = /^[ -~À-ÿŒœŠšŸŽž–’]+$/;
export function readSponsorBillingAddress(value: StoredSponsorBillingAddress): SponsorBillingAddress {
  return {
    street: value.invoiceStreet ?? "", houseNumber: value.invoiceHouseNumber ?? "",
    postalCode: value.invoicePostalCode ?? "", city: value.invoiceCity ?? "", countryCode: value.invoiceCountryCode ?? "",
  };
}
export function normalizeStructuredBillingAddress(raw: unknown): SponsorBillingAddress | null {
  if (raw === null) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new SponsorDetailValidationError("Ungültige Rechnungsadresse.");
  const input = raw as Record<string, unknown>;
  if (!addressKeys.every(key => typeof input[key] === "string")) throw new SponsorDetailValidationError("Bitte alle Adressfelder prüfen.");
  const value = Object.fromEntries(addressKeys.map(key => [key, (input[key] as string).trim()])) as SponsorBillingAddress;
  value.countryCode = value.countryCode.toUpperCase();
  if (addressKeys.every(key => !value[key])) return null;
  if (!value.street || !value.postalCode || !value.city || !/^[A-Z]{2}$/.test(value.countryCode)
      || addressKeys.some(key => value[key].length > fieldLimits[key] || (value[key] && !cleanText.test(value[key])))) {
    throw new SponsorDetailValidationError("Strasse, PLZ, Ort und Land (ISO-Code) vollständig und korrekt erfassen.");
  }
  return value;
}
export function formatSponsorBillingAddress(address: SponsorBillingAddress | null): string {
  if (!address) return "";
  return [[address.street,address.houseNumber].filter(Boolean).join(" "), [address.postalCode,address.city,address.countryCode].filter(Boolean).join(" ")].join("\n");
}
function structuredColumns(value: SponsorBillingAddress | null) {
  return { invoiceStreet: value?.street ?? null, invoiceHouseNumber: value?.houseNumber ?? null,
    invoicePostalCode: value?.postalCode ?? null, invoiceCity: value?.city ?? null, invoiceCountryCode: value?.countryCode ?? null };
}
export function completeSponsorBillingAddress(row: StoredSponsorBillingAddress): SponsorBillingAddress | null {
  try { return normalizeStructuredBillingAddress(readSponsorBillingAddress(row)); } catch { return null; }
}


/** Explicit ISO country code or common localized name; never infer country from locality. */
const countryNames: Record<string,string> = {
  schweiz:"CH", suisse:"CH", svizzera:"CH", switzerland:"CH",
  deutschland:"DE", allemagne:"DE", germany:"DE", germania:"DE",
  frankreich:"FR", france:"FR", francia:"FR", italien:"IT", italy:"IT", italia:"IT", italie:"IT",
  österreich:"AT", austria:"AT", autriche:"AT", liechtenstein:"LI",
  niederlande:"NL", netherlands:"NL", nederland:"NL", belgien:"BE", belgium:"BE",
  "vereinigtes königreich":"GB", "united kingdom":"GB", spanien:"ES", spain:"ES", portugal:"PT",
};
export function deriveSponsorBillingAddress(company: SponsorCompanyAddressValues): SponsorBillingAddress {
  const raw = (company.companyStreet ?? "").trim();
  const split = raw.match(/^(.+?)\s+(\d+[a-zA-Z]?(?:[-/]\d+[a-zA-Z]?)?)$/);
  const country = (company.companyCountry ?? "").trim();
  const countryCode = /^[a-z]{2}$/i.test(country) ? country.toUpperCase() : countryNames[country.toLowerCase()] ?? "";
  const candidate = {street:split?.[1] ?? raw,houseNumber:split?.[2] ?? "",postalCode:company.companyPostalCode ?? "",city:company.companyCity ?? "",countryCode};
  try {
    const address = normalizeStructuredBillingAddress(candidate);
    if (address) return address;
  } catch { /* explain which data source to correct */ }
  throw new SponsorDetailValidationError("Firmenadresse vollständig und QR-konform erfassen (Strasse, PLZ, Ort, Land als ISO-Code), oder separate Rechnungsadresse verwenden.");
}
