"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ArrowUpRight, Search, X } from "lucide-react";
import { isRecordResult, recordIntent, RECORD_LABELS, type RecordResult } from "@/lib/sce/global-search/records";
import { CopperGlyph } from "@/components/design-system/icons/CopperGlyph";
import { destinations, matchDestinations, permittedSearchActions } from "@/lib/sce/global-search/navigation";
import { PersonPreview } from "@/components/shared/PersonPreview";
import type { NavigationSearchProps } from "./NavigationSearch";

type Props = Omit<NavigationSearchProps, "beforeOpen"> & {
  dialog: RefObject<HTMLDialogElement | null>;
  close: () => void;
};

export default function NavigationSearchContent({ domains, domainLabel, resolveHref, navigate, permissionKeys = [], dialog, close }: Props) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    // Native dialog is already open; focus the actual combobox when its code arrives.
    if (dialog.current?.open) input.current?.focus();
  }, [dialog]);
  const id = useId();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [remote, setRemote] = useState<{ query: string; rows: RecordResult[]; failed: boolean } | null>(null);
  const intent = recordIntent(query);
  const eligible = intent.eligible;
  const remoteCurrent = eligible && remote?.query === query ? remote : null;
  const actions = permittedSearchActions(domains,permissionKeys);
  const nav = intent.reference ? [] : intent.action
    ? matchDestinations(actions,intent.text)
    : matchDestinations(destinations(domains, domainLabel),query);
  const frequent = [
    ...(domains.some(domain=>domain.destinations.some(item=>item.href==="/dashboard/aufgaben"))?["Meine offenen Aufgaben"]:[]),
    ...(domains.some(domain=>domain.destinations.some(item=>item.key==="club-entwicklung"))?["Meine Ziele","Meine Strategien"]:[]),
    ...(actions.length?["> Aufgabe erstellen"]:[]),
  ];
  const results = [
    ...(remoteCurrent?.rows ?? []).map(row => ({ ...row, path: RECORD_LABELS[row.kind], record: true as const })),
    ...nav.map(row => ({ ...row, record: false as const })),
  ].slice(0, 8);
  const selected = index < results.length ? index : 0;
  const active = results[selected];
  function changeQuery(value: string) {
    setQuery(value);
    setRemote(null);
    setIndex(0);
    dialog.current?.querySelector("ul")?.scrollTo?.(0, 0);
  }

  useEffect(() => {
    if (!eligible) return;
    const controller = new AbortController();
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/sce/search", {
          method: "POST", credentials: "same-origin", cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }), signal: controller.signal,
        });
        if (!response.ok) throw new Error("search");
        const payload = await response.json();
        if (!Array.isArray(payload.results)) throw new Error("search");
        if (current) {
          setRemote({ query, rows: payload.results.filter(isRecordResult).slice(0, 8), failed: false });
          setIndex(0);
        }
      } catch {
        if (current && !controller.signal.aborted) setRemote({ query, rows: [], failed: true });
      }
    }, 180);
    return () => { current = false; window.clearTimeout(timer); controller.abort(); };
  }, [eligible, query]);

  function choose(row: typeof results[number]) {
    close();
    navigate(row.record ? row.href : resolveHref(row.href));
  }

  return (
      <div className="flex h-full max-h-dvh flex-col pt-[env(safe-area-inset-top)] sm:max-h-[80dvh]">
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--border)] px-4 py-2">
          <Search size={20} aria-hidden />
          <input ref={input} type="text" role="combobox" aria-label="Verein durchsuchen" autoComplete="off"
            aria-controls={id} aria-expanded={true} aria-autocomplete="list" maxLength={180}
            aria-activedescendant={results.length ? id + selected : undefined}
            className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-3 text-base focus-visible:outline-2"
            placeholder="Name, Titel, Ticket-Nr. oder Seite …" value={query}
            onChange={e => changeQuery(e.target.value)}
            onKeyDown={e => {
              if (!results.length || e.nativeEvent.isComposing) return;
              if (e.key === "Enter") { e.preventDefault(); choose(results[selected]); }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const next = (selected + (e.key === "ArrowUp" ? -1 : 1) + results.length) % results.length;
                setIndex(next);
                document.getElementById(id + next)?.scrollIntoView?.({ block: "nearest" });
              }
            }} />
          <button type="button" className="grid size-11 place-items-center rounded-full" aria-label="Suche schliessen"
            onClick={close}><X aria-hidden size={19} /></button>
        </div>
        {!query.trim() && frequent.length>0 && <div role="group" aria-label="Häufige Suchanfragen"
          className="flex shrink-0 gap-2 overflow-x-auto px-4 pt-3">
          {frequent.map(label =>
            <button type="button" key={label} onClick={() => { changeQuery(label); input.current?.focus(); }}
              className="min-h-11 shrink-0 rounded-full border border-[var(--border)] px-3 text-sm hover:bg-[var(--surface-2)] focus-visible:outline-2">{label}</button>)}
        </div>}
        <p role="status" className="px-5 pt-4 text-sm text-[var(--text-2)]">
          {intent.action ? results.length ? "Verfügbare Aktionen · öffnet ein Formular" : "Keine verfügbaren Aktionen" : intent.unsupported ? "Diese Suchoption ist noch nicht verfügbar. Suche nach Name, Titel oder Ticket-Nr." :
            eligible && !remoteCurrent ? "Einträge werden gesucht …" :
            remoteCurrent?.failed ? "Eintragssuche vorübergehend nicht verfügbar." :
            !results.length ? "Keine passenden Ergebnisse in den verfügbaren Bereichen" : query.trim() ? "Suchergebnisse" : "Schnellzugriff"}
        </p>
        <ul id={id} role="listbox" aria-label="Suchergebnisse" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 sm:flex-auto">
          {results.map((row, i) => <li role="option" aria-selected={i === selected} key={(row.record?"record:":"nav:")+row.href} id={id + i}
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 hover:bg-[var(--surface-2)] aria-selected:bg-[var(--sce-color-surface-selected)]"
            onClick={() => choose(row)}>
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--surface-2)]">
              {row.record ? <CopperGlyph name={row.kind === "strategies" ? "initiative" : row.kind === "goals" ? "goal" :
                row.kind === "folders" ? "documents" : row.kind === "documents" ? "document" : row.kind === "people" ? "member" :
                row.kind === "teams" ? "team" : row.kind === "orgUnits" ? "organisation" : "tasks"} size={16}/> : <Search size={15} aria-hidden />}
            </span>
            <div className="min-w-0 flex-1 break-words text-sm"><strong>{row.title}</strong>
              <div className="text-xs text-[var(--text-2)]">{row.path}{row.record && row.reference ? " · " + row.reference : ""}</div>
            </div>
            {row.record && row.status && <span className="max-w-[30%] shrink-0 break-words text-right text-xs text-[var(--text-2)]">{row.status}</span>}
            <ArrowUpRight className="shrink-0 text-[var(--text-2)]" size={15} aria-hidden />
          </li>)}
        </ul>
        {/* Keep profile actions outside the listbox. Never fetch additional person data. */}
        {active?.record && active.kind === "people" && (
          <div className="flex shrink-0 items-center gap-3 border-t border-[var(--border)] px-4 py-1 text-sm">
            <PersonPreview key={active.href} name={active.title} profileHref={active.href} size={32} />
            <span className="shrink-0 text-xs text-[var(--text-2)]">Personenkarte</span>
          </div>
        )}
        <div className="shrink-0 border-t border-[var(--border)] px-5 py-3 text-xs text-[var(--text-2)] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <span>Datensätze und Seiten · Workspace: «Dokument …» / «Ordner …»</span>
          <span className="hidden sm:float-right sm:inline">↑ ↓ Auswählen · Enter Öffnen · Esc Schliessen</span>
        </div>
      </div>
  );
}
