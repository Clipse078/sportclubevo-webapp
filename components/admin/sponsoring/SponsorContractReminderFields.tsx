"use client";

import { useId, useState } from "react";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import {
  SceInlineMultiPersonPicker,
  type SceInlineMultiPersonChip,
} from "@/components/sce/list-selector/SceInlineMultiPersonPicker";

const PRESETS = [3, 6, 9, 12];

export function SponsorContractReminderFields({
  monthsBefore, personIds, recipients, onChange, disabled,
}: {
  monthsBefore: number[];
  personIds: string[];
  recipients: SceInlineMultiPersonChip[];
  onChange: (monthsBefore: number[], personIds: string[]) => void;
  disabled: boolean;
}) {
  const customId = useId();
  const [custom, setCustom] = useState("");
  const [known, setKnown] = useState(recipients);
  const customMonth = Number(custom);
  const validCustom = Number.isInteger(customMonth) && customMonth >= 1 && customMonth <= 120;
  const options = [...new Set([...PRESETS, ...monthsBefore])].sort((a, b) => a - b);

  return (
    <fieldset disabled={disabled} className="mt-4 min-w-0 space-y-3 border-t border-[var(--border)] pt-3">
      <legend className="text-sm font-semibold">Vertragserinnerungen</legend>
      <p className="text-xs text-[var(--text-2)]">
        Vor Vertragsende per E-Mail und als Benachrichtigung. Versand nur bei aktiven Verträgen.
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {options.map((month) => (
          <label key={month} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <NativeSwitch
              checked={monthsBefore.includes(month)}
              onChange={(event) => onChange(event.target.checked
                ? [...monthsBefore, month]
                : monthsBefore.filter((entry) => entry !== month), personIds)}
            />
            {month} {month === 1 ? "Monat" : "Monate"}
          </label>
        ))}
      </div>
      <div>
        <label htmlFor={customId} className="block text-xs font-medium">Eigener Vorlauf in Monaten</label>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <input
            id={customId}
            type="number"
            min={1}
            max={120}
            step={1}
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            className="min-h-11 w-24 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-sm"
          />
          <button
            type="button"
            className="min-h-11 text-sm font-medium underline disabled:opacity-50"
            disabled={!validCustom || options.includes(customMonth)}
            onClick={() => {
              onChange([...monthsBefore, customMonth], personIds);
              setCustom("");
            }}
          >
            Hinzufügen
          </button>
        </div>
      </div>
      <SceInlineMultiPersonPicker
        label="Empfängerinnen und Empfänger"
        searchEndpoint="/api/sponsoring/reminder-recipients"
        selectedIds={personIds}
        onSelectedIdsChange={(ids) => onChange(monthsBefore, ids)}
        onSelectionKnown={(entries) => setKnown((previous) => [...previous, ...entries])}
        knownById={new Map<string, SceInlineMultiPersonChip>([
          ...personIds.map((id) => [id, { id, label: "Person nicht verfügbar" }] as const),
          ...known.map((entry) => [entry.id, entry] as const),
        ])}
        disabled={disabled}
      />
    </fieldset>
  );
}
