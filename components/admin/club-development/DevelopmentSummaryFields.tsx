"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { PeoplePicker, type PersonPickerResult } from "@/components/shared/PeoplePicker";

type Props = {
  id: string; strategy?: boolean; editable: boolean; updated: string;
  personId?: string | null; owner?: string | null;
  start?: string | null; end?: string | null; period: string;
  children: ReactNode;
};

export default function DevelopmentSummaryFields(props: Props) {
  const { id, strategy, owner, personId, editable, updated, children } = props;
  const initial = personId ? { id: personId, firstName: "", lastName: "", displayName: owner ?? "", email: null, phone: null } : null;
  const [person, setPerson] = useState<PersonPickerResult | null>(initial);
  const [start, setStart] = useState(props.start ?? "");
  const [end, setEnd] = useState(props.end ?? "");
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const [pending, transition] = useTransition();
  const router = useRouter();

  function save() {
    if (editing === "dates" && start && end && start > end) return setError("Ende liegt vor dem Beginn.");
    const change = editing === "owner" ? { responsiblePersonId: person?.id ?? null }
      : strategy ? { periodStartsAt: start || null, periodEndsAt: end || null }
      : { startsAt: start || null, endsAt: end || null };
    transition(async () => {
      try {
        const response = await fetch(strategy ? "/api/club-development/club-strategy" : "/api/targets/" + encodeURIComponent(id), {
          method: strategy ? "PUT" : "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(strategy ? { clubStrategyId: id, ...change } : { field: "summary", before: updated, value: change }),
        });
        if (!response.ok) throw new Error();
        setEditing("");
        router.refresh();
      } catch {
        setError("Speichern fehlgeschlagen. Bitte Angaben prüfen oder neu laden.");
      }
    });
  }

  function row(key: string, label: string, display: string, editor: ReactNode) {
    return <div><dt>{label}</dt><dd>
      {!editable ? display : editing === key ? <fieldset disabled={pending} className="min-w-0 space-y-2">
        {editor}
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap gap-3 text-[var(--sce-primary)]">
          <button className="min-h-10 font-semibold" type="button" onClick={save}>Speichern</button>
          <button type="button" onClick={() => setEditing("")}>Abbrechen</button>
        </div>
      </fieldset> : <button type="button" disabled={!!editing || pending}
        className="flex min-h-10 w-full items-center justify-between gap-2 text-left hover:underline"
        onClick={() => {
          setPerson(initial); setStart(props.start ?? ""); setEnd(props.end ?? "");
          setError(""); setEditing(key);
        }}>
        {display}<Pencil size={14} className="shrink-0 text-[var(--sce-primary)]" aria-hidden/>
        <span className="sr-only">{label} bearbeiten</span>
      </button>}
    </dd></div>;
  }
  return <>
    {row("owner", "Verantwortlich", owner || "Nicht zugewiesen",
      <PeoplePicker selected={person} onSelect={setPerson} onClearSelected={() => setPerson(null)}/>)}
    {children}
    {row("dates", "Zeitraum", props.period, <>
      <label className="block">Beginn<input type="date" className="fca-input w-full" value={start} onChange={e => setStart(e.target.value)}/></label>
      <label className="block">Ende<input type="date" className="fca-input w-full" value={end} onChange={e => setEnd(e.target.value)}/></label>
    </>)}
  </>;
}
