"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { EMPTY_SPONSOR_BILLING_ADDRESS, readSponsorCompanyFields } from "@/lib/sponsoring/sponsor-billing-details";
import { SponsorBillingFields } from "./SponsorBillingFields";
import { SponsorCompanyFields } from "./SponsorCompanyFields";
import { SponsorLabelsField } from "./SponsorLabelsField";
import type { SponsorLabelColors } from "@/lib/sponsoring/sponsor-labels";

type CategoryOption = { id: string; name: string };

export function SponsorOrganisationCreateForm({ categories, labelOptions = [], labelColors }: { categories: CategoryOption[]; labelOptions?: string[]; labelColors?: SponsorLabelColors }) {
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    categoryId: "",
    notes: "",
    ...readSponsorCompanyFields({}),
    invoiceAddress: "",
    invoiceAddressSameAsCompany: false,
    invoiceBillingAddress: EMPTY_SPONSOR_BILLING_ADDRESS,
    invoiceEmail: "",
  });
  const [labels, setLabels] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/sponsoring/organisations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          labels,
          ...readSponsorCompanyFields(form),
          invoiceAddress: form.invoiceAddress,
          invoiceAddressSameAsCompany: form.invoiceAddressSameAsCompany,
          ...(!form.invoiceAddressSameAsCompany ? {invoiceBillingAddress:form.invoiceBillingAddress} : {}),
          invoiceEmail: form.invoiceEmail,
          categoryId: form.categoryId || null,
          notes: form.notes.trim() ? form.notes : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !data.id) {
        setError(data.error ?? "Sponsor konnte nicht erstellt werden.");
        return;
      }
      router.push(`/dashboard/sponsoring/${data.id}`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="w-full min-w-0 max-w-2xl space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
      <label className="block text-sm font-medium text-[var(--text-2)]">
        Name
        <input
          className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-sm"
          value={form.name}
          onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
        />
      </label>
      <label className="block text-sm font-medium text-[var(--text-2)]">
        Kategorie
        <select
          className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-sm"
          value={form.categoryId}
          onChange={(e) => setForm((prev) => ({ ...prev, categoryId: e.target.value }))}
        >
          <option value="">Keine Kategorie</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </label>
      <SponsorCompanyFields values={form} onChange={values => setForm(prev => ({ ...prev, ...values }))} disabled={saving} />
      <SponsorBillingFields values={form} onChange={values => setForm(prev => ({ ...prev, ...values }))} disabled={saving} />
      <SponsorLabelsField labels={labels} options={labelOptions} colors={labelColors} onChange={setLabels} disabled={saving} />
      <label className="block text-sm font-medium text-[var(--text-2)]">
        Notizen
        <textarea
          className="mt-1.5 min-h-28 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-sm"
          value={form.notes}
          onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
        />
      </label>
      {error ? <p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p> : null}
      <Button className="min-h-11 w-full sm:w-auto" type="button" onClick={handleSubmit} disabled={saving}>
        {saving ? "Erstellen…" : "Sponsor anlegen"}
      </Button>
    </div>
  );
}