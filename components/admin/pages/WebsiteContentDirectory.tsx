"use client";
import { WebsiteContentTable, WebsiteContentRow } from "@/components/admin/pages/WebsiteContentTable";
import type { ReactNode, ComponentType } from "react";

import { useState, useEffect, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { Blocks, PenLine, Plus, Eye, EyeOff, Trash2, RefreshCw, AlertTriangle } from "lucide-react";
import { SectionCard, EmptyState } from "@/components/ui/page";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";

type ContentStatus = "DRAFT" | "IN_REVIEW" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
type FilterStatus = "ALL" | ContentStatus;

type DirectoryProps = {
  canDelete?: boolean;
  icon: ReactNode;
  Badge: ComponentType<{status: ContentStatus}>;
} & (
  | { kind: "news"; readOnly?: boolean; canPublish?: boolean }
  | { kind: "pages"; readOnly?: false; canPublish: true }
);

const FILTERS: { label: string; value: FilterStatus }[] = [
  { label: "Alle", value: "ALL" },
  { label: "Entwurf", value: "DRAFT" },
  { label: "In Prüfung", value: "IN_REVIEW" },
  { label: "Geplant", value: "SCHEDULED" },
  { label: "Veröffentlicht", value: "PUBLISHED" },
  { label: "Archiviert", value: "ARCHIVED" },
];

const PAGE_SIZE = 25;
type DirectoryItem = {
  id: string;
  title: string;
  slug: string;
  status: ContentStatus;
  publishedAt: string | null;
  updatedAt: string;
};
const control = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-50";
const dateFormat = new Intl.DateTimeFormat("de-CH",{day:"2-digit",month:"2-digit",year:"numeric"});
function formatDate(value: string | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : "–";
}

export function WebsiteContentDirectory({kind, icon, Badge, canDelete=false, canPublish=false, readOnly=false}: DirectoryProps) {
  const isNews = kind === "news";
  const label = isNews ? "News" : "Seiten";
  const item = isNews ? "Artikel" : "Seite";
  const endpoint = isNews ? "/api/news" : "/api/website-pages";
  const route = "/dashboard/website/" + kind;
  const directory = readOnly ? "read" : canPublish ? "publish" : "edit";
  const [filter,setFilter] = useState<FilterStatus>("ALL");
  const [page,setPage] = useState(0);
  const [revision,setRevision] = useState(0);
  const [result,setResult] = useState<{query:string;records:DirectoryItem[];total:number;error?:string}>();
  const [writing,setWriting] = useState(false);
  const [notice,setNotice] = useState("");
  const [deleteTarget,setDeleteTarget] = useState<{id:string;title:string}|null>(null);
  const [deleteError,setDeleteError] = useState<string|null>(null);
  const lock=useRef(false);
  const heading=useRef<HTMLParagraphElement>(null);
  const restoreFocus=useRef(false);
  const offset=page*PAGE_SIZE;
  const status=readOnly ? "PUBLISHED" : filter;
  const query=[kind,directory,status,offset,revision].join(":");
  const current = result?.query === query ? result : undefined;
  const ready = Boolean(current);
  const records = current?.records ?? [];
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
        const response=await fetch(endpoint+"?"+params,{signal:controller.signal,cache:"no-store"});
        if (!response.ok) {
          if(!disposed) setResult({query,records:[],total:0,error:response.status===403||response.status===401
            ? "Zugriff geändert. Bitte die Seite neu laden." : label+" konnten nicht geladen werden."});
          return;
        }
        const data=await response.json();
        if(disposed) return;
        const rows:DirectoryItem[]=isNews ? data?.articles : data?.pages;
        const size:number=data?.meta?.total;
        if (
          !Number.isSafeInteger(size) || size < 0 ||
          data.meta?.offset !== offset || data.meta?.limit !== PAGE_SIZE ||
          !Array.isArray(rows) || rows.length > Math.min(PAGE_SIZE, Math.max(0, size-offset)) ||
          rows.some(row => !row || typeof row.id !== "string" || !row.id || row.id === "." || row.id === ".." ||
            typeof row.title !== "string" || typeof row.slug !== "string" ||
            typeof row.updatedAt !== "string" || (row.publishedAt !== null && typeof row.publishedAt !== "string") ||
            !FILTERS.some(option => option.value !== "ALL" && option.value === row.status) ||
            (status !== "ALL" && row.status !== status)) ||
          new Set(rows.map(row => row.id)).size !== rows.length
        ) throw Error("Invalid directory response");
        // Deleting or moving the final record on a page can shrink the list.
        if(offset>0 && offset>=size) {
          setPage(Math.max(0,Math.ceil(size/PAGE_SIZE)-1));
          return;
        }
        if(!rows.length && size>0) throw Error("Inconsistent directory count");
        setResult({query,records:rows,total:size});
      }catch{
        if(!disposed) setResult({query,records:[],total:0,error:label+" konnten nicht geladen werden. Bitte erneut laden."});
      }finally{ clearTimeout(timer); }
    }
    void read();
    return ()=>{disposed=true;clearTimeout(timer);controller.abort();};
  },[query,status,offset,directory,isNews,label,endpoint]);

  // The page count and keyboard focus must be committed together; a passive
  // effect can leave focus on the removed pager until after the new list paints.
  useLayoutEffect(()=>{
    if(!ready || !restoreFocus.current) return;
    restoreFocus.current=false;
    heading.current?.focus();
  },[ready,query]);

  function reload(){
    restoreFocus.current=true;
    setRevision(value=>value+1);
  }

  async function handlePublish(id:string,currentStatus:ContentStatus){
    if(lock.current || !canPublish || readOnly || currentStatus==="IN_REVIEW") return;
    lock.current=true;
    setWriting(true);
    setNotice("");
    const unpublish=currentStatus==="PUBLISHED";
    try{
      const response=await fetch(endpoint+"/"+encodeURIComponent(id)+"/publish"+(unpublish?"?action=unpublish":""),{method:"POST",signal:AbortSignal.timeout(15_000)});
      const payload=await response.json();
      const record=isNews ? payload?.article : payload?.page;
      if(!response.ok || record?.id!==id ||
        !(unpublish ? record.status==="DRAFT" : ["PUBLISHED","SCHEDULED"].includes(record.status))) throw Error("Unconfirmed");
      setNotice(item+(unpublish?" depubliziert.":record.status==="SCHEDULED"?" geplant.":" veröffentlicht."));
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
      const response=await fetch(endpoint+"/"+encodeURIComponent(deleteTarget.id),{method:"DELETE",signal:AbortSignal.timeout(15_000)});
      if(response.status!==204) {
        if(response.status===403) setDeleteError(isNews?"Keine Berechtigung zum Löschen dieses Artikels.":"Keine Berechtigung zum Löschen dieser Seite.");
        else throw Error("Unconfirmed");
        return;
      }
      setDeleteTarget(null);
      setNotice(item+" gelöscht.");
      reload();
    }catch{
      setDeleteTarget(null);
      setNotice("Löschung nicht bestätigt. Bitte die Liste prüfen.");
      reload();
    }finally{ lock.current=false;setWriting(false); }
  }

  const pages=Math.ceil(total/PAGE_SIZE);
  function pager(position: "oben" | "unten"){
    return pages>1 ? <nav aria-label={(isNews?"Artikelseiten ":"Seitennavigation ")+position} className="flex flex-wrap items-center gap-2 text-sm">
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
          <div role="group" aria-label={item+"status"} className="flex min-w-0 flex-wrap gap-1">
            {FILTERS.map(f=><button type="button" key={f.value} aria-pressed={filter===f.value}
              className={control+" aria-pressed:border-[var(--sce-primary)] aria-pressed:bg-[var(--surface)] aria-pressed:font-semibold aria-pressed:text-[var(--sce-primary)] forced-colors:aria-pressed:outline"}
              disabled={writing} onClick={()=>{if(page!==0||filter!==f.value){restoreFocus.current=false;setResult(undefined);setPage(0);setFilter(f.value);setNotice("");}}}>{f.label}</button>)}
          </div>}
        <button type="button" className={control+" shrink-0"} disabled={writing||!ready} onClick={reload} aria-label={label+" aktualisieren"}>
          <RefreshCw aria-hidden className={"size-4 "+(!ready?"motion-safe:animate-spin":"")} />
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <p ref={heading} tabIndex={-1} role="status" aria-atomic="true"
          className="scroll-mt-24 text-sm text-[var(--text-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
          {writing ? "Änderung läuft …" : !ready ? label+" werden geladen …" : error ? "Liste nicht verfügbar" :
            total ? (offset+1)+"–"+(offset+records.length)+" von "+total+(isNews?" Artikeln":" Seiten") : "Keine Treffer"}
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
      ) : !records.length ? (
        <EmptyState icon={icon}
          heading={readOnly?"Noch keine veröffentlichten Artikel":filter!=="ALL"?(isNews?"Keine Artikel mit diesem Status":"Keine Seiten mit diesem Status"):(isNews?"Noch keine Artikel":"Noch keine Seiten")}
          description={readOnly?"Veröffentlichte News erscheinen hier.":filter!=="ALL"?"Wähle einen anderen Status.":isNews?"Erstelle den ersten Newsartikel.":"Erstelle die erste statische Seite für deine Website."}
          action={readOnly?undefined:filter!=="ALL" ?
            <button type="button" className={control} onClick={()=>{restoreFocus.current=true;setFilter("ALL");setPage(0);}}>{isNews?"Alle Artikel anzeigen":"Alle Seiten anzeigen"}</button> :
            <Link href={route+"/new"} className="fca-button-primary"><Plus aria-hidden className="size-4" />{isNews?"Ersten Artikel erstellen":"Erste Seite erstellen"}</Link>} />
      ) : (
        <WebsiteContentTable label={label} showActions={!readOnly}>
          {records.map((record) => (
            <WebsiteContentRow key={record.id} title={record.title} slug={record.slug}
              status={<Badge status={record.status} />}
              published={formatDate(record.publishedAt)} updated={formatDate(record.updatedAt)}>
              {!readOnly ? (
                <>
                  {!isNews && (
                    <Link prefetch={false} href={route+"/"+encodeURIComponent(record.id)+"/builder"}
                      className="sce-icon-button" title="Page Builder" aria-label={"Page Builder · " + record.title}>
                      <Blocks aria-hidden className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  <Link
                    prefetch={false} href={route+"/"+encodeURIComponent(record.id)+"/edit"}
                    className="sce-icon-button"
                    title="Bearbeiten" aria-label={"Bearbeiten · " + record.title}
                  >
                    <PenLine className="h-3.5 w-3.5" />
                  </Link>
                  {/* Only show publish toggle for non-review statuses */}
                  {canPublish && record.status !== "IN_REVIEW" && (
                    <button
                      type="button"
                      onClick={() => handlePublish(record.id, record.status)}
                      disabled={writing}
                      className="sce-icon-button"
                      aria-label={(record.status === "PUBLISHED" ? "Depublizieren" : "Veröffentlichen") + " · " + record.title}
                      title={
                        record.status === "PUBLISHED"
                          ? "Depublizieren"
                          : "Veröffentlichen"
                      }
                    >
                      {record.status === "PUBLISHED" ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ id: record.id, title: record.title })}
                      disabled={writing}
                      className="sce-icon-button text-rose-700"
                      title="Endgültig löschen" aria-label={"Endgültig löschen · " + record.title}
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
        title={item+" endgültig löschen"}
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
