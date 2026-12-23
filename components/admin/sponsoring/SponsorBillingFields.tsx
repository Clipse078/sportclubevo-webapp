"use client";

import { useId } from "react";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import { deriveSponsorBillingAddress, formatSponsorBillingAddress, type SponsorBillingAddress, type SponsorCompanyAddressValues } from "@/lib/sponsoring/sponsor-billing-details";

export type SponsorBillingFormValues = { invoiceAddress: string; invoiceEmail: string; invoiceBillingAddress: SponsorBillingAddress; invoiceAddressSameAsCompany: boolean };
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
  values: SponsorBillingFormValues & SponsorCompanyAddressValues; onChange: (next: SponsorBillingFormValues) => void; disabled?: boolean;
}) {
  const toggleId = useId();
  // Only return billing state; company fields are read-only inputs to this component.
  const billing: SponsorBillingFormValues = {invoiceAddress:values.invoiceAddress,invoiceEmail:values.invoiceEmail,invoiceBillingAddress:values.invoiceBillingAddress,invoiceAddressSameAsCompany:values.invoiceAddressSameAsCompany};
  let linkedAddress = "";
  let linkError = "";
  if (values.invoiceAddressSameAsCompany) {
    try { linkedAddress = formatSponsorBillingAddress(deriveSponsorBillingAddress(values)); }
    catch (error) { linkError = error instanceof Error ? error.message : "Firmenadresse prüfen."; }
  }
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4 rounded-xl border border-[var(--border)] p-3">
      <legend className="px-1 text-sm font-semibold">Rechnungsdaten</legend>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-semibold">Rechnungsadresse</legend>
        <SwitchToggle id={toggleId} checked={values.invoiceAddressSameAsCompany} disabled={disabled}
          label="Identisch mit Firmenadresse" description="Übernimmt die Firmenadresse auch bei späteren Änderungen."
          onChange={checked => onChange({...billing, invoiceAddressSameAsCompany:checked})} />
        {values.invoiceAddressSameAsCompany ? <div className="rounded-lg border border-[var(--border)] p-3" aria-live="polite">
          <p className="text-xs font-medium text-[var(--text-2)]">Rechnungsadresse für Finanzen</p>
          {linkError ? <p role="alert" className="mt-1 text-sm text-[var(--sce-danger)]">{linkError}</p> : <p className="mt-1 whitespace-pre-line text-sm [overflow-wrap:anywhere]">{linkedAddress}</p>}
        </div> : <>
        <p className="text-xs text-[var(--text-2)]">Diese Adresse wird für Finanzrechnungen vorgeschlagen. Strasse, PLZ, Ort und Land zusammen erfassen.</p>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {fields.map(field => <label key={field.key} className={label}>{field.label}
            <input autoComplete={field.auto} maxLength={field.max} className={control} value={values.invoiceBillingAddress[field.key]} placeholder={field.key==="countryCode"?"CH":undefined}
              onChange={e => onChange({...billing,invoiceBillingAddress:{...values.invoiceBillingAddress,[field.key]:field.key==="countryCode"?e.target.value.toUpperCase():e.target.value}})} />
          </label>)}
        </div></>}
      </fieldset>
      {values.invoiceAddress && <label className={label}>Bisherige Rechnungsadresse (Freitext)
        <textarea rows={3} maxLength={1000} className={control} value={values.invoiceAddress} onChange={e=>onChange({...billing,invoiceAddress:e.target.value})}/>
        <span className="block text-xs">Bleibt erhalten und wird nicht automatisch in die QR-Adresse übernommen.</span>
      </label>}
      <label className={label}>Rechnungs-E-Mail
        <input type="email" autoComplete="email" maxLength={254} className={control} value={values.invoiceEmail} onChange={e => onChange({ ...billing, invoiceEmail: e.target.value })} placeholder="buchhaltung@beispiel.ch" />
      </label>
    </fieldset>
  );
}
