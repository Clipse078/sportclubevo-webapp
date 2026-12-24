"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

type Row = { id: string; incoming: boolean; hasFiles: boolean; content: ReactNode };
const views = [
  ["all", "Alle"], ["incoming", "Eingang"], ["outgoing", "Ausgang"], ["files", "Mit Anhang"],
] as const;
type View = typeof views[number][0];
const control = "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]";

/** Filter only the authorized page. Keep message bodies and attachment
 * rendering in server slots. A manual refresh reuses route authorization. */
export function RecordTimelineView({ rows, navigation, latest }: {
  rows: Row[]; navigation: ReactNode; latest: boolean;
}) {
  const [view,setView] = useState<View>("all");
  const [pending,startTransition] = useTransition();
  const router = useRouter();
  const lastMessage = useRef<HTMLDivElement>(null);
  // Local comparison only. The parent remounts per record and cursor.
  // Never store read receipts or mark unrelated messages as read.
  const [known, setKnown] = useState(() => new Set(rows.map(row => row.id)));
  const additions = latest ? rows.filter(row => row.incoming && !known.has(row.id)) : [];
  const jump = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!jump.current) return;
    const target = list.current?.children.item(rows.findIndex(row => row.id === jump.current));
    jump.current = null;
    if (target instanceof HTMLElement) {
      target.focus({preventScroll:true});
      target.scrollIntoView({block:"start",behavior:"instant"});
    }
  }, [known, rows]);
  const counts = {all:rows.length, incoming:0, outgoing:0, files:0};
  const visible = rows.filter(row => {
    const direction = row.incoming ? "incoming" : "outgoing";
    counts[direction]++;
    if (row.hasFiles) counts.files++;
    return view === "all" || view === direction || (view === "files" && row.hasFiles);
  });
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-medium text-[var(--foreground)]">Nachrichten auf diesem Profil</h3>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {navigation}
        {latest && <button type="button" className={control} aria-disabled={pending}
          onClick={()=>{if (!pending) startTransition(()=>router.refresh())}}>
          Aktualisieren
        </button>}
      </div>
    </div>
    {(rows.length>1 || view!=="all") && <div role="group" aria-label="Nachrichten dieser Seite filtern"
      className="grid min-w-0 grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
      {views.map(([key,label]) => <button key={key} type="button" aria-pressed={key===view}
        onClick={()=>setView(key)} className={control+" [overflow-wrap:anywhere] aria-pressed:border-[var(--sce-primary)] aria-pressed:bg-[var(--surface-2)] aria-pressed:font-bold forced-colors:aria-pressed:outline"}>
        {label} <span aria-hidden="true" className="text-xs tabular-nums">{counts[key]}</span>
      </button>)}
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2">
    <p role="status" aria-atomic="true" className="text-xs text-[var(--text-2)]">
      {pending ? "Verlauf wird aktualisiert …" : !rows.length ? "Noch keine Nachrichten auf diesem Profil." :
        visible.length ? visible.length+" von "+rows.length+" auf dieser Seite · Älteste zuerst" :
        "Keine Treffer auf dieser Seite. Wähle «Alle», um den gesamten Abschnitt zu sehen."}
      {!pending && additions.length > 0 && <span className="mt-1 block font-semibold text-[var(--foreground)]">
        {additions.length === 1 ? "Eine neue Antwort" : additions.length+" neue Antworten"} auf dieser Seite.
      </span>}
    </p>
    {additions.length > 0 && <button type="button" className={control}
      onClick={() => {
        jump.current = additions[0]!.id;
        setView("all");
        setKnown(new Set(rows.map(row => row.id)));
      }}>{additions.length === 1 ? "Neue Antwort anzeigen" : "Zur ersten neuen Antwort"}</button>}
    {visible.length>3 && <button type="button" className={control} onClick={()=>{
      lastMessage.current?.focus({preventScroll:true});
      lastMessage.current?.scrollIntoView({block:"start",behavior:"instant"});
    }}>Zur letzten Nachricht</button>}
    </div>
    <div ref={list} className="min-w-0 space-y-3" aria-busy={pending}>
      {visible.map((row,index)=><div key={row.id}
        ref={index===visible.length-1 && visible.length>3 ? lastMessage : undefined}
        tabIndex={-1}
        className="min-w-0 scroll-mt-24 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
        {row.content}
      </div>)}
    </div>
  </div>;
}
