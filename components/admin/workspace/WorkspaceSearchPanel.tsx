import Link from "next/link";
import { Search, FileText, FolderClosed, ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { WorkspaceSearchInput, WorkspaceSearchResult } from "@/lib/workspace/search-workspace";
import { WORKSPACE_SEARCH_LIMIT } from "@/lib/workspace/search-workspace";

const path="/dashboard/workspace";
const control="min-h-11 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]";
export async function WorkspaceSearchPanel({ input, result, failed=false }: { input: WorkspaceSearchInput; result?: { rows: WorkspaceSearchResult[]; truncated: boolean }; failed?: boolean }) {
  const t=await getTranslations("Workspace.globalDiscovery");
  const date=new Intl.DateTimeFormat("de-CH",{dateStyle:"medium"});
  return <section className="mb-4 min-w-0 space-y-3" aria-label={t("title")}>
    <form action={path} method="get" className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 lg:flex lg:flex-wrap" data-testid="workspace-global-search-form">
      <label className="col-span-3 flex min-h-11 min-w-0 lg:flex-[1_1_240px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 focus-within:outline-2 focus-within:outline-[var(--sce-primary)]">
        <Search size={16} aria-hidden className="shrink-0 text-[var(--muted)]"/>
        <input name="q" type="search" aria-label={t("title")} placeholder={t("placeholder")} defaultValue={input.q} maxLength={120} required className="min-w-0 w-full bg-transparent text-sm outline-none"/>
      </label>
      <select name="type" defaultValue={input.type} aria-label={t("type")} className={control+" w-full lg:w-auto"}>
        {(["all","folder","pdf","image","other"] as const).map(key=><option key={key} value={key}>{t(key)}</option>)}
      </select>
      <select name="sort" defaultValue={input.sort} aria-label={t("sort")} className={control+" w-full lg:w-auto"}>
        {(["name","modified"] as const).map(key=><option key={key} value={key}>{t(key)}</option>)}
      </select>
      <button type="submit" aria-label={t("submit")} className="fca-button-primary min-h-11 min-w-11 max-[379px]:w-11 max-[379px]:!px-0">
        <Search size={18} aria-hidden className="min-[380px]:hidden"/>
        <span className="hidden min-[380px]:inline">{t("submit")}</span>
      </button>
      {input.q && <Link prefetch={false} href={path} className="sce-link-primary col-span-3 inline-flex min-h-11 items-center px-2 text-sm">{t("clear")}</Link>}
    </form>
    {failed ? <p role="alert" className="rounded-xl border border-[var(--border)] p-4 text-sm">{t("error")}</p> : result ? <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]" data-testid="workspace-global-results">
      <p role="status" className="border-b border-[var(--border)] px-4 py-3 text-sm font-medium">{result.truncated ? t("limited",{count:WORKSPACE_SEARCH_LIMIT}) : t("count",{count:result.rows.length})}</p>
      {result.rows.length ? <ul className="divide-y divide-[var(--border)]">{result.rows.map(row=><li key={row.kind+":"+row.id}>
        <Link prefetch={false} href={path+"?"+(row.kind==="folder"?"folder":"document")+"="+encodeURIComponent(row.id)} className="flex min-h-11 min-w-0 items-center gap-3 px-4 py-3 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
          {row.kind==="folder"?<FolderClosed size={18} aria-hidden className="shrink-0 text-[var(--sce-primary)]"/>:<FileText size={18} aria-hidden className="shrink-0 text-[var(--sce-primary)]"/>}
          <span className="min-w-0 flex-1"><span className="block text-sm font-semibold [overflow-wrap:anywhere]">{row.name}</span><span className="block text-xs text-[var(--text-2)] [overflow-wrap:anywhere]">{t(row.kind==="folder"?"folder":"document")}{row.parentName?" · "+row.parentName:""} · {date.format(row.updatedAt)}</span></span>
          <ChevronRight size={16} aria-hidden className="shrink-0 text-[var(--muted)]"/>
        </Link>
      </li>)}</ul> : <p className="px-4 py-8 text-center text-sm text-[var(--text-2)]">{t("empty")}</p>}
    </div> : null}
  </section>;
}
