import {ArticleThumb} from "./ArticlePhoto";
import { Package, ChevronRight } from "lucide-react";
import {trackingLabels} from "./inventory-tracking";
import type { CatalogFilter, CatalogView } from "./stock-catalog";

const path = "/vereinsleitung/material";
const number = new Intl.NumberFormat("de-CH");
const n = (value: number) => number.format(value);
const field = "min-h-11 min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm";
const button = "fca-button-secondary min-h-11";
const panel = "min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)]";
const head = "flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 rounded-t-2xl";

function href(filter: CatalogFilter, params: Record<string,string> = {}) {
  return path + "?" + new URLSearchParams({ sicht:"katalog", ...(filter.q ? {q:filter.q}:{}),
    ...(filter.category ? {kategorie:filter.category}:{}),status:filter.status, ...params });
}

export function StockCatalog({view,filter,canIssue,photos={}}:{view:CatalogView; filter:CatalogFilter;canIssue:boolean;photos?:Record<string,{src:string;name:string}>}) {
  if (!view.ok) return <section className={panel+" p-4"} role="alert">
    <h2 className="font-semibold">Katalog nicht verfügbar</h2>
    <p className="mt-2 text-[var(--text-2)]">{view.reason==="limit"?"Der Bestand ist zu gross für eine vollständige Übersicht.":"Die Bestandsdaten müssen überprüft werden."} Es werden keine unvollständigen Zahlen angezeigt.</p>
    <a className={button+" mt-3"} href={path}>Zur Bestandsliste</a>
  </section>;
  const item = view.selected;
  const itemHref = item ? path+"?"+new URLSearchParams({item:item.id}) : "";
  return <section aria-label="Artikelkatalog" className="min-w-0 space-y-3">
    <form method="get" action={path} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="sicht" value="katalog"/>
      <input type="search" name="q" aria-label="Artikel suchen" placeholder="Artikel suchen …" maxLength={100} defaultValue={filter.q} className={field+" w-full sm:w-auto sm:flex-1"}/>
      <select name="kategorie" aria-label="Kategorie" defaultValue={filter.category} className={field+" flex-1 sm:flex-none"}>
        <option value="">Alle Kategorien</option>{filter.category&&!view.categories.includes(filter.category)&&<option value={filter.category}>{filter.category}</option>}
        {view.categories.map(category=><option key={category} value={category}>{category}</option>)}
      </select>
      <select name="status" aria-label="Bestand" defaultValue={filter.status} className={field+" flex-1 sm:flex-none"}>
        <option value="active">Aktive Artikel</option><option value="archive">Archivierte Artikel</option><option value="all">Alle Artikel</option>
      </select>
      <button className={button}>Suchen</button>{(filter.q||filter.category||filter.status!=="active")&&<a className={button} href={path+"?sicht=katalog"}>Zurücksetzen</a>}
    </form>
    <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <div className={panel}>
        <div className={head}><h2 className="font-semibold">Katalog</h2><span className="text-xs tabular-nums">{n(view.count)} Artikel</span></div>
        <div className="hidden grid-cols-[minmax(0,1.8fr)_1fr_1fr_1fr_1fr] gap-2 px-4 py-2 text-xs font-semibold text-[var(--text-2)] sm:grid">
          <span>Artikel</span><span>Verfügbar</span><span>Ausgegeben</span><span>Reserviert</span><span>Minimum</span>
        </div>
        {view.items.length===0&&<p className="p-4 text-[var(--text-2)]">Keine Artikel entsprechen der Auswahl.</p>}
        {view.items.map(row=><a key={row.id} aria-current={item?.id===row.id?"true":undefined}
          href={href(filter,{seite:String(view.page),artikel:row.id})} className={"grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-[var(--border)] px-4 py-2 focus-visible:outline-2 sm:grid-cols-[minmax(0,1.8fr)_1fr_1fr_1fr_1fr] "+(item?.id===row.id?"bg-[var(--sce-color-surface-selected)]":"hover:bg-[var(--surface-2)]")}>
          <span className="flex min-w-0 items-center gap-2"><ArticleThumb key={photos[row.id]?.src??row.id} photo={photos[row.id]}/>
            <span className="min-w-0"><strong className="block break-words text-sm">{row.title}</strong><span className="text-xs text-[var(--text-2)]">{[row.category,row.location,row.trackingMode&&trackingLabels[row.trackingMode],row.serialNumber,row.sample&&"Testartikel",row.archived&&"Archiviert"].filter(Boolean).join(" · ")}</span></span></span>
          <span className="text-right font-semibold tabular-nums sm:text-left">{n(row.free)} <span className="sm:hidden text-xs font-normal">frei</span><ChevronRight className="ml-1 inline sm:hidden" size={15} aria-hidden/></span>
          <span className="col-start-1 text-xs tabular-nums text-[var(--text-2)] sm:col-start-auto sm:text-sm">{n(row.issued)} <span className="sm:hidden">ausgegeben</span></span>
          <span className="text-right text-xs tabular-nums text-[var(--text-2)] sm:text-left sm:text-sm">{n(row.reserved)} <span className="sm:hidden">reserviert</span></span>
          <span className="text-right text-xs tabular-nums text-[var(--text-2)] sm:text-left sm:text-sm"><span className="sm:hidden">Min. </span>{n(row.minimum)}</span>
        </a>)}
        {view.pages>1&&<nav aria-label="Katalogseiten" className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] p-3">
          {view.page>1?<a className={button} href={href(filter,{seite:String(view.page-1)})}>Zurück</a>:<span/>}
          <span className="text-xs tabular-nums">Seite {view.page} / {view.pages}</span>
          {view.page<view.pages?<a className={button} href={href(filter,{seite:String(view.page+1)})}>Weiter</a>:<span/>}
        </nav>}
      </div>
      {item&&<div className="min-w-0 space-y-3">
        <section className={panel} aria-label="Artikeldetails">
          <div className={head}><h2 className="font-semibold break-words">{item.title}</h2></div>
          <div className="space-y-3 p-4">
            {photos[item.id]&&<ArticleThumb key={photos[item.id].src} photo={photos[item.id]} large/>}<p className="flex items-center gap-2 text-sm text-[var(--text-2)]"><Package size={24} aria-hidden/>{[item.category,item.location,item.trackingMode&&trackingLabels[item.trackingMode],item.serialNumber,item.sample&&"Testartikel",item.archived&&"Archiviert"].filter(Boolean).join(" · ")||"Mengenbestand"}</p>
            <dl className="divide-y divide-[var(--border)]">
              {[["Gesamt",item.total],["Verfügbar",item.free],["Ausgegeben",item.issued],["Reserviert",item.reserved],["Reparatur",item.repair],["Mindestbestand",item.minimum]].map(([label,value])=><div key={label} className="flex items-center justify-between py-2"><dt>{label}</dt><dd className="font-semibold tabular-nums">{n(Number(value))}</dd></div>)}
            </dl>
            {!item.archived&&item.free<=item.minimum&&<p data-sce-status-tone="waiting" className="rounded-xl p-2">Nachbestellen prüfen</p>}
            <div className="flex flex-wrap gap-2"><a className={button} href={itemHref}>{item.archived?"Artikel anzeigen":"Artikel bearbeiten"}</a>
              {!item.archived&&item.free>0&&item.trackingMode==="consumable"?<a className="fca-button-primary min-h-11" href={itemHref+"#bestand-aendern"}>Verbrauch buchen</a>:canIssue&&!item.archived&&item.free>0&&<a className="fca-button-primary min-h-11" href={itemHref+"#ausgeben"}>Ausgeben</a>}
              {item.issued>0&&<a className={button} href={itemHref+"#ausleihen"}>Ausleihen</a>}
            </div>
          </div>
        </section>
        {view.distribution&&<section className={panel} aria-label="Teamzuordnungen">
          <div className={head}><h2 className="font-semibold">Teamzuordnungen</h2></div>
          <p className="px-4 py-2 text-xs text-[var(--text-2)]">Offene Ausgaben · saisonübergreifend</p>
          {view.distribution.teams.length===0&&<p className="px-4 pb-3 text-sm">Keine offenen Team-Ausgaben.</p>}
          {view.distribution.teams.map(team=><a key={team.id} href={path+"?"+new URLSearchParams({sicht:"teams",team:team.id})}
            className="flex min-h-12 items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-2 hover:bg-[var(--surface-2)] focus-visible:outline-2">
            <span className="min-w-0 break-words">{team.name}{!team.isActive&&" · Inaktiv"}</span><strong className="shrink-0 tabular-nums">{n(team.issued)} Stk.</strong>
          </a>)}
          {view.distribution.unresolved>0&&<p className="p-4 text-xs text-[var(--text-2)]">{n(view.distribution.unresolved)} Stück mit nicht verfügbarer Teamzuordnung. <a href={itemHref+"#ausleihen"} className="underline">Prüfen</a></p>}
        </section>}
      </div>}
    </div>
  </section>;
}
