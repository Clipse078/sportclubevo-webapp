"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { SponsorLabelPills, SponsorLabelsField } from "./SponsorLabelsField";

export function SponsorLabelsSection({ organisationId, initialLabels, options, canManage }: {
  organisationId: string;
  initialLabels: string[];
  options: string[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initialLabels);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const current = initialLabels;
  if (!canManage && !current.length) return null;

  async function save() {
    if (saving || !canManage) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/sponsoring/organisations/${encodeURIComponent(organisationId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ labels: draft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Labels konnten nicht gespeichert werden.");
      // The server canonicalises existing label spellings; display its authoritative result.
      setEditing(false);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Labels konnten nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return <section aria-label="Sponsoring-Labels" className="mt-4 border-t border-[var(--border)] pt-4">
    {editing ? <>
      <SponsorLabelsField labels={draft} options={options} onChange={setDraft} disabled={saving} />
      {error && <p role="alert" className="mt-2 text-sm text-[var(--sce-danger)]">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" className="min-h-11" onClick={save} disabled={saving}>{saving ? "Speichern…" : "Labels speichern"}</Button>
        <Button type="button" variant="secondary" className="min-h-11" onClick={() => setEditing(false)} disabled={saving}>Abbrechen</Button>
      </div>
    </> : <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 flex-1 space-y-1.5">
        <h2 className="text-sm font-semibold">Sponsoring-Labels</h2>
        {current.length ? <SponsorLabelPills labels={current} /> : <p className="text-sm text-[var(--text-2)]">Keine Labels</p>}
      </div>
      {canManage && <Button type="button" variant="secondary" className="min-h-11" onClick={() => { setDraft(current); setError(""); setEditing(true); }}>Labels bearbeiten</Button>}
    </div>}
  </section>;
}
