"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Clock, FolderClosed, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import type { WorkspaceFolderDto } from "@/lib/workspace/dto";
import { CreateRootFolderDialog } from "./CreateRootFolderDialog";

type Props = {
  folders: WorkspaceFolderDto[];
  canManage: boolean;
};

function indexFolders(folders: WorkspaceFolderDto[]) {
  const entries: { id: string; name: string; path: string; root: boolean; search: string }[] = [];
  function walk(items: WorkspaceFolderDto[], path: string) {
    for (const folder of items) {
      entries.push({
        id: folder.id, name: folder.name, path, root: !path,
        search: folder.name.toLocaleLowerCase(),
      });
      walk(folder.children, path ? path + " › " + folder.name : folder.name);
    }
  }
  walk(folders, "");
  return entries;
}

export function WorkspaceNoFolderSelectedPanel({ folders, canManage }: Props) {
  const t = useTranslations("Workspace.folders");
  const nav = useTranslations("Workspace.navigation");
  const label = useTranslations("Workspace.directory");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(24);
  function search(value: string) { setLimit(24); setQuery(value); }
  const index = useMemo(() => indexFolders(folders), [folders]);
  const normalized = query.trim().toLocaleLowerCase();
  const matches = index.filter(item => normalized ? item.search.includes(normalized) : item.root);

  return (
    <section aria-label={nav("foldersSection")} className="min-w-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[var(--surface-2)] to-white p-4 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <FolderClosed size={20} aria-hidden className="text-[var(--sce-primary)]" />
          {nav("foldersSection")}{" "}
          <span aria-live="polite" className="text-sm font-normal tabular-nums text-[var(--text-2)]">{matches.length}</span>
        </h2>
        {canManage && folders.length > 0 && <CreateRootFolderDialog prominent />}
        {folders.length > 0 && <input type="search" aria-label={label("search")} placeholder={label("search")}
          value={query} onChange={event => search(event.target.value)}
          onKeyDown={event => { if (event.key === "Escape") search(""); }}
          className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-white px-3 text-base sm:w-72" />}
        <div className="flex w-full flex-wrap gap-2 text-sm lg:hidden">
          <Link href="/dashboard/workspace?hub=recent" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-white px-3">
            <Clock size={16} aria-hidden /> {nav("recent")}
          </Link>
          <Link href="/dashboard/workspace?hub=favorites" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-white px-3">
            <Star size={16} aria-hidden /> {nav("favorites")}
          </Link>
        </div>
      </header>
      {folders.length === 0 ? (
        <div className="mx-auto max-w-md px-5 py-10 text-center">
          <h3 className="font-semibold">{t("welcomeTitle")}</h3>
          <p className="my-3 text-sm leading-6 text-[var(--text-2)]">{canManage ? t("welcomeDescription") : t("noPermissionNote")}</p>
          {canManage && <CreateRootFolderDialog prominent />}
        </div>
      ) : matches.length === 0 ? (
        <div className="p-6 text-center text-sm">
          <p role="status">{label("empty")}</p>
          <button type="button" className="min-h-11 font-semibold text-[var(--sce-primary)]" onClick={() => search("")}>{label("reset")}</button>
        </div>
      ) : (
        <ul className="grid gap-3 p-4 sm:grid-cols-2 sm:p-6 2xl:grid-cols-3">
          {matches.slice(0, limit).map(item => (
            <li key={item.id} className="min-w-0">
              <Link aria-label={item.path ? item.name + " · " + item.path : item.name} href={"/dashboard/workspace?folder=" + encodeURIComponent(item.id)} prefetch={false}
                className="flex h-full min-h-16 items-center gap-3 rounded-xl border border-[var(--border)] p-3 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--surface-2)] text-[var(--sce-primary)]">
                  <FolderClosed size={20} aria-hidden />
                </span>
                <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
                  <strong>{item.name}</strong>
                  {item.path && <span className="mt-1 block text-xs text-[var(--text-2)]">{item.path}</span>}
                </span>
                <ChevronRight className="shrink-0 text-[var(--muted)]" size={16} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {matches.length > limit && (
        <div className="pb-4 text-center">
          <button type="button" onClick={() => setLimit(count => count + 24)}
            className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--sce-primary)]">
            {label("more")}
          </button>
        </div>
      )}
    </section>
  );
}
