"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Palette, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { MAX_SPONSOR_LABEL_LENGTH, MAX_SPONSOR_LABELS, normalizeSponsorLabels, sponsorLabelKey, SPONSOR_LABEL_PALETTE, getSponsorLabelColor, isSponsorLabelColor, type SponsorLabelColor, type SponsorLabelColors } from "@/lib/sponsoring/sponsor-labels";

const EMPTY_COLORS: SponsorLabelColors = {};

function labelStyle(color: SponsorLabelColor) {
  const palette = SPONSOR_LABEL_PALETTE[color];
  return { backgroundColor: palette.background, color: palette.foreground, borderColor: palette.border };
}

export function SponsorLabelPills({ labels, colors = EMPTY_COLORS }: { labels: readonly string[]; colors?: Readonly<SponsorLabelColors> }) {
  if (!labels.length) return null;
  return <span className="flex min-w-0 flex-wrap gap-1.5" aria-label="Sponsoring-Labels">
    {labels.map(label => <span key={sponsorLabelKey(label)} style={labelStyle(getSponsorLabelColor(colors, label))} data-label-color={getSponsorLabelColor(colors, label)} className="inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium [overflow-wrap:anywhere]">
      {label}
    </span>)}
  </span>;
}

/** Colour choices show the exact pill treatment rather than an unstyled select option. */
export function SponsorLabelColorPalette({ label, color, onSelect, disabled = false }: {
  label: string; color: SponsorLabelColor; onSelect: (color: SponsorLabelColor) => void; disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={`Farbpalette für ${label}`} className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-2">
      {Object.entries(SPONSOR_LABEL_PALETTE).map(([key, palette]) => {
        if (!isSponsorLabelColor(key)) return null;
        const selected = color === key;
        return <button key={key} type="button" disabled={disabled} aria-pressed={selected} aria-label={`${palette.name} für ${label}`} data-palette-color={key}
          className="flex min-h-11 min-w-0 items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ ...labelStyle(key), boxShadow: selected ? `inset 0 0 0 1px ${palette.foreground}` : undefined }}
          onClick={() => onSelect(key)}>
          <span className="min-w-0 [overflow-wrap:anywhere]">{palette.name}</span>
          <span className="flex size-4 shrink-0 items-center justify-center">{selected ? <Check size={15} aria-hidden /> : null}</span>
        </button>;
      })}
    </div>
  );
}

export function SponsorLabelsField({ labels, options, onChange, colors = EMPTY_COLORS, onColorChange, disabled = false }: {
  labels: string[];
  options: readonly string[];
  onChange: (labels: string[]) => void;
  colors?: Readonly<SponsorLabelColors>;
  onColorChange?: (label: string, color: SponsorLabelColor) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const paletteRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const activeLabel = labels.find(label => sponsorLabelKey(label) === activeKey);
  const activeColor = activeLabel ? getSponsorLabelColor(colors, activeLabel) : "neutral";
  useEffect(() => {
    if (activeKey) paletteRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
  }, [activeKey]);

  function closePalette() {
    setActiveKey(null);
    triggerRef.current?.focus();
  }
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
    {onColorChange && labels.length > 0 && <p className="text-xs text-[var(--text-2)]">Farben gelten für dieses Label bei allen Sponsoren des Vereins.</p>}
    {labels.length > 0 && <ul className="flex min-w-0 flex-wrap items-start gap-2">
      {labels.map(label => {
        const key = sponsorLabelKey(label);
        const color = getSponsorLabelColor(colors, label);
        const expanded = activeKey === key;
        return <li key={key} className="flex max-w-full min-w-0 items-center gap-0.5 rounded-2xl border p-0.5" style={labelStyle(color)}>
          {onColorChange ? <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2" aria-label={`Farbe für ${label}: ${SPONSOR_LABEL_PALETTE[color].name}`} aria-expanded={expanded} aria-controls={expanded ? id + "-palette" : undefined} disabled={disabled}
            onClick={event => {
              if (expanded) closePalette();
              else { triggerRef.current = event.currentTarget; setActiveKey(key); }
            }}>
            <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
            <ChevronDown size={15} aria-hidden className={`shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button> : <span className="min-w-0 px-3 py-2 text-sm font-medium [overflow-wrap:anywhere]">{label}</span>}
          <button type="button" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2" aria-label={`Label entfernen: ${label}`} disabled={disabled} onClick={() => {
            if (expanded) setActiveKey(null);
            onChange(labels.filter(value => sponsorLabelKey(value) !== key));
          }}><X size={15} aria-hidden /></button>
        </li>;
      })}
    </ul>}
    {activeLabel && onColorChange && <div id={id+"-palette"} ref={paletteRef} className="min-w-0 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm sm:p-4"
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); closePalette(); } }}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Palette size={16} aria-hidden className="shrink-0 text-[var(--text-2)]" />
          <span className="text-sm font-semibold">Farbe auswählen</span>
          <SponsorLabelPills labels={[activeLabel]} colors={colors} />
        </div>
        <Button type="button" variant="secondary" className="min-h-11" onClick={closePalette}>Fertig</Button>
      </div>
      <SponsorLabelColorPalette label={activeLabel} color={activeColor} disabled={disabled} onSelect={color => onColorChange(activeLabel, color)} />
      <p className="text-xs text-[var(--text-2)]">Vorschau · Änderungen werden erst mit Speichern übernommen.</p>
    </div>}
    <div className="flex flex-wrap gap-2">
      <input id={id} list={id+"-options"} className="min-h-11 min-w-0 flex-[1_1_13rem] rounded-xl border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm" value={draft} maxLength={MAX_SPONSOR_LABEL_LENGTH} placeholder="Vorhandenes oder neues Label" disabled={disabled || atLimit} onChange={event => { setDraft(event.target.value); setError(""); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }} />
      <datalist id={id+"-options"}>{available.map(label => <option key={sponsorLabelKey(label)} value={label} />)}</datalist>
      <Button type="button" variant="secondary" className="min-h-11" disabled={disabled || atLimit || !draft.trim()} onClick={add}>Hinzufügen</Button>
    </div>
    {error && <p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p>}
    {atLimit && <p className="text-sm text-[var(--text-2)]">Maximal 30 Labels pro Sponsor.</p>}
  </div>;
}
