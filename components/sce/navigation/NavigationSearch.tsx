"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, Search, X } from "lucide-react";
import { destinations, matchDestinations } from "@/lib/sce/global-search/navigation";
import type { NavigationDomain } from "@/lib/nav/app-navigation-domains";

type Props = {
  domains: readonly NavigationDomain[];
  domainLabel: (d: NavigationDomain) => string;
  resolveHref: (href: string) => string;
  navigate: (href: string) => void;
  beforeOpen: () => void;
};

export function NavigationSearch({ domains, domainLabel, resolveHref, navigate, beforeOpen }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const results = open ? matchDestinations(destinations(domains, domainLabel), query) : [];
  const selected = index < results.length ? index : 0;

  useEffect(() => {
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
  }, []);

  function choose(href: string) {
    dialog.current?.close();
    navigate(resolveHref(href));
  }

  return <>
    <button type="button" ref={trigger} aria-label="Navigation durchsuchen" aria-haspopup="dialog"
      aria-keyshortcuts="Control+k Meta+k" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-slate-100 focus-visible:outline-2 dark:hover:bg-slate-800"
      onClick={() => {
        beforeOpen();
        setIndex(0);
        setQuery("");
        setOpen(true);
        dialog.current?.showModal();
        input.current?.focus();
      }}><Search size={19} aria-hidden /></button>
    <dialog ref={dialog} aria-label="Navigation durchsuchen"
      onClose={() => { setOpen(false); setQuery(""); trigger.current?.focus(); }}
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}
      className="fixed inset-0 m-auto h-dvh max-h-dvh w-full max-w-none bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/35 sm:mt-[10dvh] sm:h-auto sm:max-h-[80dvh] sm:max-w-[min(45rem,94vw)] sm:rounded-2xl dark:bg-slate-900 dark:text-white">
      <div className="flex h-full max-h-dvh flex-col pt-[env(safe-area-inset-top)] sm:max-h-[80dvh]">
        <div className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 py-2 dark:border-slate-700">
          <Search size={20} aria-hidden />
          <input ref={input} type="text" role="combobox" aria-label="Seite suchen" autoComplete="off"
            aria-controls={id} aria-expanded={open} aria-autocomplete="list" maxLength={180}
            aria-activedescendant={results.length ? id + selected : undefined}
            className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-3 text-base focus-visible:outline-2"
            placeholder="Seite suchen …" value={query}
            onChange={e => { setQuery(e.target.value); setIndex(0); e.target.closest("dialog")?.querySelector("ul")?.scrollTo(0, 0); }}
            onKeyDown={e => {
              if (!results.length || e.nativeEvent.isComposing) return;
              if (e.key === "Enter") { e.preventDefault(); choose(results[selected].href); }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const next = (selected + (e.key === "ArrowUp" ? -1 : 1) + results.length) % results.length;
                setIndex(next);
                document.getElementById(id + next)?.scrollIntoView({ block: "nearest" });
              }
            }} />
          <button type="button" className="grid size-11 place-items-center rounded-full" aria-label="Suche schliessen"
            onClick={() => dialog.current?.close()}><X aria-hidden size={19} /></button>
        </div>
        <p role="status" className="px-5 pt-4 text-sm text-slate-600 dark:text-slate-300">
          {!results.length ? "Keine passende Seite gefunden" : query.trim() ? "Passende Seiten" : "Schnellzugriff"}
        </p>
        <ul id={id} role="listbox" aria-label="Seiten" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 sm:flex-auto">
          {results.map((row, i) => <li role="option" aria-selected={i === selected} key={row.href} id={id + i}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-slate-100 aria-selected:bg-orange-50 aria-selected:text-orange-950 dark:hover:bg-slate-800 dark:aria-selected:bg-orange-950 dark:aria-selected:text-orange-100"
            onClick={() => choose(row.href)}>
            <div className="min-w-0 break-words text-sm"><strong>{row.title}</strong><div className="text-xs opacity-75">{row.path}</div></div>
            <ArrowUpRight size={16} aria-hidden />
          </li>)}
        </ul>
        <div className="hidden border-t border-slate-200 px-5 py-3 text-xs sm:block dark:border-slate-700">↑ ↓ Auswählen · Enter Öffnen · Esc Schliessen</div>
      </div>
    </dialog>
  </>;
}
