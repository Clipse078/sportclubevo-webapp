"use client";

import { useId, useState } from "react";
import { Tag, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { MAX_SPONSOR_LABEL_LENGTH, MAX_SPONSOR_LABELS, normalizeSponsorLabels, sponsorLabelKey } from "@/lib/sponsoring/sponsor-labels";

export function SponsorLabelPills({ labels }: { labels: readonly string[] }) {
  if (!labels.length) return null;
  return <span className="flex min-w-0 flex-wrap gap-1.5" aria-label="Sponsoring-Labels">
    {labels.map(label => <span key={sponsorLabelKey(label)} className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] [overflow-wrap:anywhere]">
      <Tag size={12} aria-hidden className="shrink-0" />{label}
    </span>)}
  </span>;
}

export function SponsorLabelsField({ labels, options, onChange, disabled = false }: {
  labels: string[];
  options: readonly string[];
  onChange: (labels: string[]) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const available = options.filter(option => !labels.some(label => sponsorLabelKey(label) === sponsorLabelKey(option)));
  const atLimit = labels.length >= MAX_SPONSOR_LABELS;

  function add() {
    if (disabled || atLimit || !draft.trim()) return;
    try {
      const next = normalizeSponsorLabels([...labels, draft], options);
      onChange(next);
      setDraft("");
      setError("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Label ungültig.");
    }
  }

  return <div className="min-w-0 space-y-2">
    <label htmlFor={id} className="block text-sm font-medium text-[var(--text-2)]">Sponsoring-Labels</label>
    {labels.length > 0 && <ul className="flex min-w-0 flex-wrap gap-2">
      {labels.map(label => <li key={sponsorLabelKey(label)} className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)] pl-3 text-sm text-[var(--foreground)]">
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
        <button type="button" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2" aria-label={`Label entfernen: ${label}`} disabled={disabled} onClick={() => onChange(labels.filter(value => sponsorLabelKey(value) !== sponsorLabelKey(label)))}><X size={15} aria-hidden /></button>
      </li>)}
    </ul>}
    <div className="flex flex-wrap gap-2">
      <input id={id} list={id+"-options"} className="min-h-11 min-w-0 flex-[1_1_13rem] rounded-xl border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm" value={draft} maxLength={MAX_SPONSOR_LABEL_LENGTH} placeholder="Vorhandenes oder neues Label" disabled={disabled || atLimit} onChange={event => { setDraft(event.target.value); setError(""); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }} />
      <datalist id={id+"-options"}>{available.map(label => <option key={sponsorLabelKey(label)} value={label} />)}</datalist>
      <Button type="button" variant="secondary" className="min-h-11" disabled={disabled || atLimit || !draft.trim()} onClick={add}>Hinzufügen</Button>
    </div>
    {error && <p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p>}
    {atLimit && <p className="text-sm text-[var(--text-2)]">Maximal 30 Labels pro Sponsor.</p>}
  </div>;
}
