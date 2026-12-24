"use client";

import type { SponsorCompanyFormValues } from "@/lib/sponsoring/sponsor-billing-details";

const control = "mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm";
const label = "block min-w-0 text-sm font-medium text-[var(--text-2)]";
const fields = [
  { key: "companyStreet", label: "Strasse und Hausnummer", type: "text", auto: "section-company address-line1", max: 240, wide: true },
  { key: "companyPostalCode", label: "PLZ", type: "text", auto: "section-company postal-code", max: 24 },
  { key: "companyCity", label: "Ort", type: "text", auto: "section-company address-level2", max: 120 },
  { key: "companyCountry", label: "Land", type: "text", auto: "section-company country-name", max: 80 },
  { key: "companyPhone", label: "Firmentelefon", type: "tel", auto: "section-company tel", max: 64 },
  { key: "companyEmail", label: "Firmen-E-Mail", type: "email", auto: "section-company email", max: 254 },
  { key: "websiteUrl", label: "Website", type: "url", auto: "section-company url", max: 2048, placeholder: "https://…" },
] as const;

export function SponsorCompanyFields({ values, onChange, disabled = false }: {
  values: SponsorCompanyFormValues; onChange: (next: SponsorCompanyFormValues) => void; disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 rounded-xl border border-[var(--border)] p-3">
      <legend className="px-1 text-sm font-semibold">Firmenkontakt</legend>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {fields.map(field => (
          <label key={field.key} className={label + ("wide" in field ? " sm:col-span-2" : "")}>{field.label}
            <input type={field.type} autoComplete={field.auto} maxLength={field.max} className={control}
              value={values[field.key]} placeholder={"placeholder" in field ? field.placeholder : undefined}
              onChange={e => onChange({ ...values, [field.key]: e.target.value })} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
