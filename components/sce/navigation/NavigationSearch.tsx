"use client";

import { type RefObject, type KeyboardEvent as ReactKey, useImperativeHandle, lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowUpRight, Search, X, ClipboardList, Target, Compass, Plus } from "lucide-react";
import { isRecordResult, recordIntent, RECORD_LABELS, type RecordResult } from "@/lib/sce/global-search/records";
import { CopperGlyph } from "@/components/design-system/icons/CopperGlyph";
import { destinations, matchDestinations, permittedSearchActions } from "@/lib/sce/global-search/navigation";
const PersonPreview = lazy(() => import("@/components/shared/PersonPreview").then(module => ({ default: module.PersonPreview })));
import type { NavigationDomain } from "@/lib/nav/app-navigation-domains";

export type NavigationSearchProps = {
  domains: readonly NavigationDomain[];
  domainLabel: (d: NavigationDomain) => string;
  resolveHref: (href: string) => string;
  navigate: (href: string) => void;
  beforeOpen: () => void;
  permissionKeys?: readonly string[];
  /** Only supplied by the intent launcher after an actual user action. */
  initialOpen?: boolean;
  inline?: {
    id: string;
    query: string;
    change: (value: string) => void;
    dismiss: () => void;
    input: RefObject<HTMLInputElement | null>;
    keys: RefObject<((event: ReactKey<HTMLInputElement>) => void) | null>;
  };
};

export function NavigationSearch({ domains, domainLabel, resolveHref, navigate, beforeOpen, permissionKeys = [], initialOpen=false, inline }: NavigationSearchProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const modalInput = useRef<HTMLInputElement>(null);
  const input = inline?.input ?? modalInput;
  const modalId = useId();
  const id = inline?.id ?? modalId;
  const [modalQuery, setQuery] = useState("");
  const query = inline?.query ?? modalQuery;
  const [open, setOpen] = useState(initialOpen || Boolean(inline));
  const [choice, setChoice] = useState<{ query:string; href:string; record:boolean } | null>(null);
  const [remote, setRemote] = useState<{ query: string; rows: RecordResult[]; failed: boolean } | null>(null);
  const intent = recordIntent(query);
  const eligible = open && intent.eligible;
  const remoteCurrent = eligible && remote?.query === query ? remote : null;
  const actions = permittedSearchActions(domains,permissionKeys);
  const nav = !open || intent.reference ? [] : intent.action
    ? matchDestinations(actions,intent.text)
    : matchDestinations(destinations(domains, domainLabel),query);
  const frequent = [
    ...(domains.some(domain=>domain.destinations.some(item=>item.href==="/dashboard/aufgaben"))?[{label:"Meine offenen Aufgaben",icon:ClipboardList}]:[]),
    ...(domains.some(domain=>domain.destinations.some(item=>item.key==="club-entwicklung"))?[{label:"Meine Ziele",icon:Target},{label:"Meine Strategien",icon:Compass}]:[]),
    ...(actions.length?[{label:"> Aufgabe erstellen",icon:Plus}]:[]),
  ];
  const records = (remoteCurrent?.rows ?? []).map(row => ({ ...row, path: RECORD_LABELS[row.kind], record: true as const }));
  const pages = nav.map(row => ({ ...row, record: false as const }));
  const exact = pages.find(row => row.title.trim().toLocaleLowerCase() === query.trim().toLocaleLowerCase());
  const entries = exact ? [exact,...records,...pages.filter(row=>row!==exact)] : [...records,...pages];
  const results = entries.slice(0, query.trim() ? 8 : 5);
  const pinned = choice?.query === query
    ? entries.find(row => row.href === choice.href && row.record === choice.record) : undefined;
  if (pinned && !results.includes(pinned)) results[results.length - 1] = pinned;
  const selected = pinned ? results.indexOf(pinned) : 0;
  const active = results[selected];
  function changeQuery(value: string) {
    if (inline) inline.change(value);
    else setQuery(value);
    setRemote(null);
    setChoice(null);
    dialog.current?.querySelector("ul")?.scrollTo?.(0, 0);
  }

  useEffect(()=>{
    if(!initialOpen)return;
    const modal=dialog.current;
    if (modal && !modal.open) {
      // The lazy launcher was replaced. Give the native dialog a mounted
      // return target before it records the previously focused element.
      trigger.current?.focus({preventScroll:true});
      modal.showModal();
      input.current?.focus({preventScroll:true});
    }
  },[initialOpen,input]);

  useEffect(() => {
    if (inline) return;
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.repeat || e.altKey || e.shiftKey ||
          !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      if (document.querySelector('dialog[open], [aria-modal="true"]') ||
          (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable],[role="textbox"]'))) return;
      e.preventDefault();
      trigger.current?.click();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [inline]);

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
          // Preserve deliberate keyboard selection when records replace local suggestions.
        }
      } catch {
        if (current && !controller.signal.aborted) setRemote({ query, rows: [], failed: true });
      }
    }, 180);
    return () => { current = false; window.clearTimeout(timer); controller.abort(); };
  }, [eligible, query]);

  function choose(row: typeof results[number]) {
    inline?.dismiss();
    dialog.current?.close();
    navigate(row.record ? row.href : resolveHref(row.href));
  }

  function handleKey(e: ReactKey<HTMLInputElement>) {
    if (!results.length || e.nativeEvent.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); choose(results[selected]); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (selected + (e.key === "ArrowUp" ? -1 : 1) + results.length) % results.length;
      setChoice({query, href:results[next].href, record:results[next].record});
      document.getElementById(id + next)?.scrollIntoView?.({ block: "nearest" });
    }
  }
  useImperativeHandle(inline?.keys ?? null, () => handleKey);
  const field = inline?.input;
  const hasSelection = !!pinned;
  useEffect(() => {
    if (hasSelection) document.getElementById(id + selected)?.scrollIntoView?.({block:"nearest"});
  }, [id, selected, hasSelection]);
  const activeId = results.length ? id + selected : undefined;
  useEffect(() => {
    const el = field?.current;
    if (!el) return;
    if (activeId) el.setAttribute("aria-activedescendant",activeId);
    else el.removeAttribute("aria-activedescendant");
    return () => el.removeAttribute("aria-activedescendant");
  }, [field,activeId]);

  const panel = <>
        {!query.trim() && frequent.length>0 && <div role="group" aria-label="Häufige Suchanfragen"
          className="grid shrink-0 grid-cols-2 gap-2 px-3 pt-3">
          {frequent.map(({label,icon:Icon}) =>
            <button type="button" key={label} onClick={() => { changeQuery(label); input.current?.focus({preventScroll:true}); }}
              className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-[var(--border)] px-2 py-1.5 text-left text-[0.8125rem] font-medium leading-tight hover:bg-[var(--surface-2)] focus-visible:outline-2 sm:px-3">
              <Icon aria-hidden size={16} className="shrink-0 text-[var(--sce-primary)]" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{label.replace(/^> /, "")}</span>
            </button>)}
        </div>}
        <p role="status" className="shrink-0 px-4 pt-3 text-[0.8125rem] font-semibold text-[var(--text-2)]">
          {intent.action ? results.length ? "Verfügbare Aktionen · öffnet ein Formular" : "Keine verfügbaren Aktionen" : intent.unsupported ? "Diese Suchoption ist noch nicht verfügbar. Suche nach Name, Titel oder Ticket-Nr." :
            eligible && !remoteCurrent ? "Einträge werden gesucht …" :
            remoteCurrent?.failed ? "Eintragssuche vorübergehend nicht verfügbar." :
            !results.length ? "Keine passenden Ergebnisse in den verfügbaren Bereichen" : query.trim() ? "Suchergebnisse" : "Schnellzugriff"}
        </p>
        <ul id={id} role="listbox" aria-label="Suchergebnisse" className="min-h-14 flex-1 overflow-y-auto overscroll-contain p-2 sm:flex-auto">
          {results.map((row, i) => <li role="option" aria-selected={i === selected} key={(row.record?"record:":"nav:")+row.href} id={id + i}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 hover:bg-[var(--surface-2)] aria-selected:bg-[var(--sce-color-surface-selected)]"
            onClick={() => choose(row)}>
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--surface-2)]">
              {row.record ? <CopperGlyph name={row.kind === "strategies" ? "initiative" : row.kind === "goals" ? "goal" :
                row.kind === "folders" ? "documents" : row.kind === "documents" ? "document" : row.kind === "people" ? "member" :
                row.kind === "teams" ? "team" : row.kind === "orgUnits" ? "organisation" : row.kind === "meetings" ? "committee-board" : "tasks"} size={16}/> : <Search size={15} aria-hidden />}
            </span>
            <div className="min-w-0 flex-1 break-words text-sm"><strong>{row.title}</strong>
              {(row.record || row.title !== row.path) && <div className="text-xs text-[var(--text-2)]">{row.path}{row.record && row.reference ? " · " + row.reference : ""}</div>}
            </div>
            {row.record && row.status && <span className="max-w-[30%] shrink-0 break-words text-right text-xs text-[var(--text-2)]">{row.status}</span>}
            <ArrowUpRight className="shrink-0 text-[var(--text-2)]" size={15} aria-hidden />
          </li>)}
        </ul>
        {/* Keep profile actions outside the listbox. Never fetch additional person data. */}
        {active?.record && active.kind === "people" && (
          <div className="flex shrink-0 items-center gap-3 border-t border-[var(--border)] px-4 py-1 text-sm">
            <Suspense fallback={<span role="status" className="text-xs text-[var(--text-2)]">Personenkarte wird geladen …</span>}><PersonPreview key={active.href} name={active.title} profileHref={active.href} size={32} /></Suspense>
            <span className="shrink-0 text-xs text-[var(--text-2)]">Personenkarte</span>
          </div>
        )}
        <div className="flex shrink-0 flex-wrap justify-between gap-1 border-t border-[var(--border)] px-4 py-2 text-xs text-[var(--text-2)] pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <span className={inline && !query ? "sr-only" : undefined}>Datensätze und Seiten · «Dokument …» / «Ordner …»{permissionKeys.some(key => key === "meetings.view" || key === "meetings.manage") && domains.some(domain => domain.destinations.some(item => item.href.startsWith("/vereinsleitung/meetings"))) ? " / «Sitzung …»" : ""}</span>
          <span className="hidden sm:inline">↑ ↓ Auswählen · Enter Öffnen · Esc Schliessen</span>
        </div>
  </>;
  if (inline) return <div className="sce-header-results">{panel}</div>;
  return <>
    <button type="button" ref={trigger} aria-label="Verein durchsuchen" aria-haspopup="dialog"
      aria-keyshortcuts="Control+k Meta+k" className="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-full text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline-2 min-[1840px]:h-10 min-[1840px]:w-64 min-[1840px]:justify-start min-[1840px]:rounded-xl min-[1840px]:border min-[1840px]:border-[var(--border)] min-[1840px]:px-3"
      onClick={() => {
        flushSync(() => beforeOpen());
        trigger.current?.focus({preventScroll:true});
        setChoice(null);
        setRemote(null);
        setQuery("");
        setOpen(true);
        dialog.current?.showModal();
        input.current?.focus({preventScroll:true});
      }}><Search size={19} aria-hidden /><span className="hidden flex-1 truncate text-left text-sm min-[1840px]:block">Verein durchsuchen …</span><kbd className="hidden text-xs min-[1840px]:block">Ctrl K</kbd></button>
    <dialog ref={dialog} aria-label="Verein durchsuchen"
      onCancel={event => {
        event.preventDefault();
        event.currentTarget.close();
        trigger.current?.focus({preventScroll:true});
      }}
      onClose={() => { if (dialog.current?.open) return; setOpen(false); setQuery(""); setRemote(null); trigger.current?.focus({preventScroll:true}); }}
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}
      className="fixed inset-0 m-auto h-dvh max-h-dvh w-full max-w-none bg-[var(--surface)] p-0 text-[var(--foreground)] shadow-xl backdrop:bg-slate-950/35 sm:mt-[10dvh] sm:h-auto sm:max-h-[80dvh] sm:max-w-[min(45rem,94vw)] sm:rounded-2xl">
      <div className="flex h-full max-h-dvh flex-col overflow-y-auto pt-[env(safe-area-inset-top)] sm:max-h-[80dvh]">
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--border)] px-4 py-2">
          <Search size={20} aria-hidden />
          <input ref={input} type="text" role="combobox" aria-label="Verein durchsuchen" autoComplete="off"
            aria-controls={id} aria-expanded={open} aria-autocomplete="list" maxLength={180}
            aria-activedescendant={results.length ? id + selected : undefined}
            className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-3 text-base focus-visible:outline-2"
            placeholder="Name, Titel, Ticket-Nr. oder Seite …" value={query}
            onChange={e => changeQuery(e.target.value)}
            onKeyDown={handleKey} />
          <button type="button" className="grid size-11 place-items-center rounded-full" aria-label="Suche schliessen"
            onClick={() => dialog.current?.close()}><X aria-hidden size={19} /></button>
        </div>
        {panel}
      </div>
    </dialog>
  </>;
}
