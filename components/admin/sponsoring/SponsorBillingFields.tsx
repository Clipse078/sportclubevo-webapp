"use client";

export type SponsorBillingFormValues = { websiteUrl: string; invoiceAddress: string; invoiceEmail: string };

const control = "mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm";

export function SponsorBillingFields({ values, onChange, disabled = false }: {
  values: SponsorBillingFormValues;
  onChange: (next: SponsorBillingFormValues) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 rounded-xl border border-[var(--border)] p-3">
      <legend className="px-1 text-sm font-semibold">Website &amp; Rechnungsdaten</legend>
      <label className="block min-w-0 text-sm font-medium text-[var(--text-2)]">
        Website
        <input type="url" autoComplete="url" maxLength={2048} className={control} value={values.websiteUrl} onChange={e => onChange({ ...values, websiteUrl: e.target.value })} placeholder="https://…" />
      </label>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="block min-w-0 text-sm font-medium text-[var(--text-2)]">
          Rechnungsadresse
          <textarea autoComplete="street-address" rows={3} maxLength={1000} className={control} value={values.invoiceAddress} onChange={e => onChange({ ...values, invoiceAddress: e.target.value })} placeholder={"Firma / Abteilung\nStrasse und Nr.\nPLZ Ort, Land"} />
        </label>
        <label className="block min-w-0 text-sm font-medium text-[var(--text-2)]">
          Rechnungs-E-Mail
          <input type="email" autoComplete="email" maxLength={254} className={control} value={values.invoiceEmail} onChange={e => onChange({ ...values, invoiceEmail: e.target.value })} placeholder="buchhaltung@beispiel.ch" />
        </label>
      </div>
    </fieldset>
  );
}
