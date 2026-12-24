"use client";
import { WebsiteContentTable, WebsiteContentRow } from "@/components/admin/pages/WebsiteContentTable";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { PenLine, Plus, Eye, EyeOff, Trash2, RefreshCw, AlertTriangle } from "lucide-react";
import NewsStatusBadge from "@/components/admin/news/NewsStatusBadge";
import type { ArticleStatus, NewsArticleAdminListItem } from "@/lib/news/admin-queries";
import { SectionCard, EmptyState } from "@/components/ui/page";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";

type NewsArticleListProps = {
  canDelete?: boolean;
  canPublish?: boolean;
  readOnly?: boolean;
};

type FilterStatus = "ALL" | ArticleStatus;

const FILTERS: { label: string; value: FilterStatus }[] = [
  { label: "Alle", value: "ALL" },
  { label: "Entwurf", value: "DRAFT" },
  { label: "In Prüfung", value: "IN_REVIEW" },
  { label: "Geplant", value: "SCHEDULED" },
  { label: "Veröffentlicht", value: "PUBLISHED" },
  { label: "Archiviert", value: "ARCHIVED" },
];

const PAGE_SIZE = 25;
type DirectoryItem = Pick<NewsArticleAdminListItem,"id"|"title"|"slug"|"status"|"publishedAt"|"updatedAt">;
const control = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-50";
const dateFormat = new Intl.DateTimeFormat("de-CH",{day:"2-digit",month:"2-digit",year:"numeric"});
function formatDate(value: Date | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : "–";
}

export default function NewsArticleList({ canDelete=false, canPublish=false, readOnly=false }: NewsArticleListProps) {
  const directory = readOnly ? "read" : canPublish ? "publish" : "edit";
  const [filter,setFilter] = useState<FilterStatus>("ALL");
  const [page,setPage] = useState(0);
  const [revision,setRevision] = useState(0);
  const [result,setResult] = useState<{query:string;articles:DirectoryItem[];total:number;error?:string}>();
  const [writing,setWriting] = useState(false);
  const [notice,setNotice] = useState("");
  const [deleteTarget,setDeleteTarget] = useState<{id:string;title:string}|null>(null);
  const [deleteError,setDeleteError] = useState<string|null>(null);
  const lock=useRef(false);
  const heading=useRef<HTMLParagraphElement>(null);
  const restoreFocus=useRef(false);
  const offset=page*PAGE_SIZE;
  const status=readOnly ? "PUBLISHED" : filter;
  const query=[directory,status,offset,revision].join(":");
  const current = result?.query === query ? result : undefined;
  const ready = Boolean(current);
  const articles = current?.articles ?? [];
  const total = current?.total ?? 0;
  const error = current?.error;

  useEffect(()=>{
    const controller=new AbortController();
    let disposed=false;
    const timer=setTimeout(()=>controller.abort(),15_000);
    async function read(){
      const params=new URLSearchParams({directory,limit:String(PAGE_SIZE),offset:String(offset)});
      if(status!=="ALL") params.set("status",status);
      try{
        const response=await fetch("/api/news?"+params,{signal:controller.signal,cache:"no-store"});
        if (!response.ok) {
          if(!disposed) setResult({query,articles:[],total:0,error:response.status===403||response.status===401
            ? "Zugriff geändert. Bitte die Seite neu laden." : "News konnten nicht geladen werden."});
          return;
        }
        const data=await response.json();
        if(disposed) return;
        const rows:DirectoryItem[]=data?.articles;
        const size:number=data?.meta?.total;
        if(!Array.isArray(rows) || rows.length>PAGE_SIZE || rows.length>size || data.meta?.offset!==offset || data.meta?.limit!==PAGE_SIZE ||
            !Number.isSafeInteger(size) || size<0 || rows.some(row=>!row?.id || typeof row.title!=="string" ||
              (status!=="ALL" && row.status!==status))) throw Error("Invalid news page");
        // Deleting or moving the final article on a page can shrink the list.
        if(offset>0 && offset>=size) {
          setPage(Math.max(0,Math.ceil(size/PAGE_SIZE)-1));
          return;
        }
        if(!rows.length && size>0) throw Error("Inconsistent news count");
        setResult({query,articles:rows,total:size});
      }catch{
        if(!disposed) setResult({query,articles:[],total:0,error:"News konnten nicht geladen werden. Bitte erneut laden."});
      }finally{ clearTimeout(timer); }
    }
    void read();
    return ()=>{disposed=true;clearTimeout(timer);controller.abort();};
  },[query,status,offset,directory]);

  useEffect(()=>{
    if(!ready || !restoreFocus.current) return;
    restoreFocus.current=false;
    heading.current?.focus();
  },[ready,query]);

  function reload(){
    restoreFocus.current=true;
    setRevision(value=>value+1);
  }

  async function handlePublish(id:string,currentStatus:ArticleStatus){
    if(lock.current || !canPublish || readOnly || currentStatus==="IN_REVIEW") return;
    lock.current=true;
    setWriting(true);
    setNotice("");
    const unpublish=currentStatus==="PUBLISHED";
    try{
      const response=await fetch("/api/news/"+encodeURIComponent(id)+"/publish"+(unpublish?"?action=unpublish":""),{method:"POST",signal:AbortSignal.timeout(15_000)});
      const {article}=await response.json();
      if(!response.ok || article?.id!==id ||
        !(unpublish ? article.status==="DRAFT" : ["PUBLISHED","SCHEDULED"].includes(article.status))) throw Error("Unconfirmed");
      setNotice(unpublish?"Artikel depubliziert.":article.status==="SCHEDULED"?"Artikel geplant.":"Artikel veröffentlicht.");
    }catch{
      setNotice("Änderung nicht bestätigt. Bitte den aktuellen Status prüfen.");
    }finally{
      lock.current=false;
      setWriting(false);
      reload();
    }
  }

  async function confirmDelete(){
    if(!deleteTarget || readOnly || !canDelete || lock.current) return;
    lock.current=true;
    setWriting(true);
    setDeleteError(null);
    setNotice("");
    try{
      const response=await fetch("/api/news/"+encodeURIComponent(deleteTarget.id),{method:"DELETE",signal:AbortSignal.timeout(15_000)});
      if(response.status!==204) {
        if(response.status===403) setDeleteError("Keine Berechtigung zum Löschen dieses Artikels.");
        else throw Error("Unconfirmed");
        return;
      }
      setDeleteTarget(null);
      setNotice("Artikel gelöscht.");
      reload();
    }catch{
      setDeleteTarget(null);
      setNotice("Löschung nicht bestätigt. Bitte die Liste prüfen.");
      reload();
    }finally{ lock.current=false;setWriting(false); }
  }

  const pages=Math.ceil(total/PAGE_SIZE);
  function pager(position: string){
    return pages>1 ? <nav aria-label={"Artikelseiten "+position} className="flex flex-wrap items-center gap-2 text-sm">
      <button type="button" className={control} disabled={writing||page===0}
        onClick={()=>{restoreFocus.current=true;setPage(page-1);}}>Zurück</button>
      <span className="tabular-nums">{page+1} / {pages}</span>
      <button type="button" className={control} disabled={writing||page+1>=pages}
        onClick={()=>{restoreFocus.current=true;setPage(page+1);}}>Weiter</button>
    </nav> : null;
  }

  return (
    <SectionCard noPadding>
      <div className="flex min-w-0 items-start justify-between gap-2 border-b border-[var(--border)] p-3 [[data-sce-theme=white]_&]:bg-[linear-gradient(110deg,var(--surface),var(--sce-primary-light))] forced-colors:bg-none!">
        {readOnly ? <p className="text-sm font-medium">Veröffentlichte Artikel</p> :
          <div role="group" aria-label="Artikelstatus" className="flex min-w-0 flex-wrap gap-1">
            {FILTERS.map(f=><button type="button" key={f.value} aria-pressed={filter===f.value}
              className={control+" aria-pressed:border-[var(--sce-primary)] aria-pressed:bg-[var(--surface)] aria-pressed:font-semibold aria-pressed:text-[var(--sce-primary)] forced-colors:aria-pressed:outline"}
              disabled={writing} onClick={()=>{if(page!==0||filter!==f.value){setResult(undefined);setPage(0);setFilter(f.value);setNotice("");}}}>{f.label}</button>)}
          </div>}
        <button type="button" className={control+" shrink-0"} disabled={writing||!ready} onClick={reload} aria-label="News aktualisieren">
          <RefreshCw aria-hidden className={"size-4 "+(!ready?"motion-safe:animate-spin":"")} />
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <p ref={heading} tabIndex={-1} role="status" aria-atomic="true"
          className="scroll-mt-24 text-sm text-[var(--text-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
          {writing ? "Änderung läuft …" : !ready ? "News werden geladen …" : error ? "Liste nicht verfügbar" :
            total ? (offset+1)+"–"+(offset+articles.length)+" von "+total+" Artikeln" : "Keine Treffer"}
        </p>
        {pager("oben")}
      </div>
      {notice && <p className="px-3 py-2 text-sm font-medium" role="status">{notice}</p>}
      {error ? <div role="alert" className="flex flex-wrap items-center gap-2 p-4 text-sm">
        {error}<button type="button" className={control} onClick={reload}>Erneut laden</button>
      </div> : !ready ? (
        <div aria-hidden="true" className="space-y-2 p-3">
          {Array.from({length:4},(_,i)=><div key={i} className="h-14 rounded-xl bg-[var(--surface-2)] motion-safe:animate-pulse" />)}
        </div>
      ) : !articles.length ? (
        <EmptyState icon={<ProductDomainSceIcon name="news" size={48} />}
          heading={readOnly?"Noch keine veröffentlichten Artikel":filter!=="ALL"?"Keine Artikel mit diesem Status":"Noch keine Artikel"}
          description={readOnly?"Veröffentlichte News erscheinen hier.":filter!=="ALL"?"Wähle einen anderen Status.":"Erstelle den ersten Newsartikel."}
          action={readOnly?undefined:filter!=="ALL" ?
            <button type="button" className={control} onClick={()=>{restoreFocus.current=true;setFilter("ALL");setPage(0);}}>Alle Artikel anzeigen</button> :
            <Link href="/dashboard/website/news/new" className="fca-button-primary"><Plus aria-hidden className="size-4" />Ersten Artikel erstellen</Link>} />
      ) : (
        <WebsiteContentTable label="News" showActions={!readOnly}>
          {articles.map((article) => (
            <WebsiteContentRow key={article.id} title={article.title} slug={article.slug}
              status={<NewsStatusBadge status={article.status} />}
              published={formatDate(article.publishedAt)} updated={formatDate(article.updatedAt)}>
              {!readOnly ? (
                <>
                  <Link
                    prefetch={false} href={`/dashboard/website/news/${encodeURIComponent(article.id)}/edit`}
                    className="sce-icon-button"
                    title="Bearbeiten" aria-label={"Bearbeiten · " + article.title}
                  >
                    <PenLine className="h-3.5 w-3.5" />
                  </Link>
                  {/* Only show publish toggle for non-review statuses */}
                  {canPublish && article.status !== "IN_REVIEW" && (
                    <button
                      type="button"
                      onClick={() => handlePublish(article.id, article.status)}
                      disabled={writing}
                      className="sce-icon-button"
                      aria-label={(article.status === "PUBLISHED" ? "Depublizieren" : "Veröffentlichen") + " · " + article.title}
                      title={
                        article.status === "PUBLISHED"
                          ? "Depublizieren"
                          : "Veröffentlichen"
                      }
                    >
                      {article.status === "PUBLISHED" ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ id: article.id, title: article.title })}
                      disabled={writing}
                      className="sce-icon-button text-rose-700"
                      title="Endgültig löschen" aria-label={"Endgültig löschen · " + article.title}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </>
              ) : null}
            </WebsiteContentRow>
          ))}
        </WebsiteContentTable>
      )}

      {pages>1 && <div className="flex flex-wrap justify-end border-t border-[var(--border)] p-3">{pager("unten")}</div>}
      {/* Delete confirmation dialog */}
      <Dialog
        open={!!deleteTarget}
        onClose={() => { if (!writing) { setDeleteTarget(null); setDeleteError(null); } }}
        title="Artikel endgültig löschen"
        description={deleteTarget ? `„${deleteTarget.title}" dauerhaft und unwiderruflich entfernen.` : ""}
        footer={
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-3">
            {deleteError && (
              <p role="alert" className="mr-auto text-sm text-red-700">{deleteError}</p>
            )}
            <Button
              variant="secondary"
              onClick={() => { setDeleteTarget(null); setDeleteError(null); }}
              disabled={writing}
            >
              Abbrechen
            </Button>
            <Button variant="danger" onClick={confirmDelete} loading={writing}>
              Endgültig löschen
            </Button>
          </div>
        }
      >
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <p className="font-medium text-red-800">
            Diese Aktion ist dauerhaft und kann nicht rückgängig gemacht werden.
          </p>
        </div>
      </Dialog>
    </SectionCard>
  );
}
