"use client";

import { type SponsorBillingAddress } from "@/lib/sponsoring/sponsor-billing-details";

export type SponsorBillingFormValues = { websiteUrl: string; invoiceAddress: string; invoiceEmail: string; invoiceBillingAddress: SponsorBillingAddress };
const control = "mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm";
const label = "block min-w-0 text-sm font-medium text-[var(--text-2)]";
const fields = [
  { key:"street", label:"Strasse", max:38, auto:"address-line1" },
  { key:"houseNumber", label:"Hausnummer", max:8, auto:"off" },
  { key:"postalCode", label:"PLZ", max:10, auto:"postal-code" },
  { key:"city", label:"Ort", max:30, auto:"address-level2" },
  { key:"countryCode", label:"Land (ISO-Code)", max:2, auto:"country" },
] as const;
export function SponsorBillingFields({ values, onChange, disabled = false }: {
  values: SponsorBillingFormValues; onChange: (next: SponsorBillingFormValues) => void; disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4 rounded-xl border border-[var(--border)] p-3">
      <legend className="px-1 text-sm font-semibold">Website &amp; Rechnungsdaten</legend>
      <label className={label}>Website
        <input type="url" autoComplete="url" maxLength={2048} className={control} value={values.websiteUrl} onChange={e => onChange({ ...values, websiteUrl: e.target.value })} placeholder="https://…" />
      </label>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-semibold">Rechnungsadresse</legend>
        <p className="text-xs text-[var(--text-2)]">Diese Adresse wird für Finanzrechnungen vorgeschlagen. Strasse, PLZ, Ort und Land zusammen erfassen.</p>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {fields.map(field => <label key={field.key} className={label}>{field.label}
            <input autoComplete={field.auto} maxLength={field.max} className={control} value={values.invoiceBillingAddress[field.key]} placeholder={field.key==="countryCode"?"CH":undefined}
              onChange={e => onChange({...values,invoiceBillingAddress:{...values.invoiceBillingAddress,[field.key]:field.key==="countryCode"?e.target.value.toUpperCase():e.target.value}})} />
          </label>)}
        </div>
      </fieldset>
      {values.invoiceAddress && <label className={label}>Bisherige Rechnungsadresse (Freitext)
        <textarea rows={3} maxLength={1000} className={control} value={values.invoiceAddress} onChange={e=>onChange({...values,invoiceAddress:e.target.value})}/>
        <span className="block text-xs">Bleibt erhalten und wird nicht automatisch in die QR-Adresse übernommen.</span>
      </label>}
      <label className={label}>Rechnungs-E-Mail
        <input type="email" autoComplete="email" maxLength={254} className={control} value={values.invoiceEmail} onChange={e => onChange({ ...values, invoiceEmail: e.target.value })} placeholder="buchhaltung@beispiel.ch" />
      </label>
    </fieldset>
  );
}
