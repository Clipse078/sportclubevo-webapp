"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen, ChevronRight, Search } from "lucide-react";

type Entry = { id: string; title: string; path: string };

export function KnowledgeDocumentationDirectory({pages, incomplete}: {pages: Entry[]; incomplete: boolean}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const term = query.trim().toLocaleLowerCase();
  const results = pages.filter(page => (page.title + " " + page.path).toLocaleLowerCase().includes(term));
  return <section className="mx-auto mt-5 max-w-5xl overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold">Dokumentation</h1>
        <p className="mt-1 text-sm text-[var(--text-2)]">Zugängliche Seiten lesen und öffnen.</p>
      </div>
      <label className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-[var(--border)] px-3 sm:max-w-xs">
        <Search size={18} aria-hidden="true" />
        <input aria-label="Dokumentation durchsuchen" type="search" placeholder="Seiten suchen" value={query}
          onChange={event => {setQuery(event.target.value); setLimit(30);}}
          className="min-w-0 flex-1 bg-transparent text-base outline-none"/>
      </label>
    </header>
    {incomplete && <p role="status" className="p-4 text-sm text-[var(--text-2)]">Die Übersicht konnte nicht vollständig geladen werden.</p>}
    <p aria-live="polite" className="px-4 py-2 text-xs text-[var(--text-2)] sm:px-6">{results.length} {results.length === 1 ? "Seite" : "Seiten"}</p>
    {results.length === 0 ? <p className="p-6 text-center text-sm text-[var(--text-2)]">Keine passenden Seiten.</p> :
      <ul className="divide-y divide-[var(--border)] px-4 sm:px-6">
        {results.slice(0, limit).map(page => <li key={page.id}>
          <Link href={"/dashboard/dokumentation/p/" + encodeURIComponent(page.id)} prefetch={false}
            className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--sce-primary)]"><BookOpen size={19} aria-hidden="true"/></span>
            <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]"><strong>{page.title}</strong>
              {page.path && <span className="block text-xs text-[var(--text-2)]">{page.path}</span>}</span>
            <ChevronRight size={17} className="shrink-0 text-[var(--muted)]" aria-hidden="true"/>
          </Link>
        </li>)}
      </ul>}
    {results.length > limit && <div className="p-4 text-center"><button type="button" onClick={() => setLimit(n => n + 30)} className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold">Weitere Seiten</button></div>}
  </section>;
}
