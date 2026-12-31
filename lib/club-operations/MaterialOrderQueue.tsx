import { clubAuditTime as operationTime } from "../club-audit-time";
import type { MaterialQueue, QueueRow } from "./material-order-queue";

const path="/vereinsleitung/material";
const control="min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3";
const button="fca-button-secondary min-h-11";
const panel="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] [overflow-wrap:anywhere]";
const statusLabel=(row:QueueRow)=>row.status==="ready"?"Bestand verfügbar":row.status==="shortage"?"Fehlmenge "+row.missing:"Prüfung nötig";
const tone=(row:QueueRow)=>row.status==="ready"?"success":"waiting";
const number=(v:number|null)=>v===null?"–":new Intl.NumberFormat("de-CH").format(v);
const value=(v:string|string[]|undefined)=>typeof v==="string"?v:"";
export function MaterialOrderQueue({result,params,zone}:{result:MaterialQueue;params:Record<string,string|string[]|undefined>;zone:string}){
  if(!result.ok)return <section role="alert" className={panel+" p-4"}><h2 className="font-semibold">Team-Anfragen nicht verfügbar</h2>
    <p>{result.reason==="limit"?"Die Warteschlange überschreitet die sichere Grenze. Keine unvollständigen Ergebnisse.":"Anfrage- oder Bestandsdaten widersprüchlich. Bitte prüfen."}</p>
    <a href="/dashboard/formulare-freigaben?inbox=1" className={button+" mt-3"}>Zur Freigabeliste</a></section>;
  const {rows}=result;
  const team=value(params.team),season=value(params.saison),status=value(params.status),query=value(params.q).trim().slice(0,100);
  const teamOptions=[...new Map(rows.filter(r=>r.teamId).map(r=>[r.teamId,r.teamName])).entries()].sort((a,b)=>a[1].localeCompare(b[1],"de-CH"));
  const seasonOptions=[...new Map(rows.filter(r=>r.seasonId).map(r=>[r.seasonId,r.seasonName])).entries()].sort((a,b)=>a[1].localeCompare(b[1],"de-CH"));
  const filtered=rows.filter(r=>(!team||r.teamId===team)&&(!season||r.seasonId===season)&&(!status||r.status===status)&&
    [r.title,r.id.slice(-8),r.article,r.teamName].join(" ").toLocaleLowerCase("de-CH").includes(query.toLocaleLowerCase("de-CH")));
  const pages=Math.max(1,Math.ceil(filtered.length/25));
  const current=Math.min(pages,Math.max(1,/^\d{1,5}$/.test(value(params.seite))?Number(params.seite):1));
  const paged=filtered.slice((current-1)*25,current*25);
  const selected=paged.find(r=>r.id===value(params.anfrage))??paged[0];
  const href=(overrides:Record<string,string>={})=>path+"?"+new URLSearchParams({sicht:"bestellungen",...(team?{team}:{}),...(season?{saison:season}:{}),...(status?{status}:{}),...(query?{q:query}:{}),...(current>1?{seite:String(current)}:{}),...overrides});
  const clock=operationTime(zone);
  return <section aria-label="Team-Anfragen" className="min-w-0 space-y-4">
    <form aria-label="Team-Anfragen filtern" action={path} method="get" className="flex flex-wrap gap-2">
      <input type="hidden" name="sicht" value="bestellungen"/>
      <input type="search" aria-label="Anfrage suchen" name="q" defaultValue={query} maxLength={100} placeholder="Anfrage suchen …" className={control+" flex-1"}/>
      <select aria-label="Team" name="team" defaultValue={team} className={control}><option value="">Alle Teams</option>{teamOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <select aria-label="Saison" name="saison" defaultValue={season} className={control}><option value="">Alle Saisons</option>{seasonOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <select aria-label="Status" name="status" defaultValue={status} className={control}><option value="">Alle Status</option><option value="shortage">Fehlmenge</option><option value="ready">Bestand verfügbar</option><option value="review">Prüfung nötig</option></select>
      <button className={button}>Suchen</button>{(team||season||status||query)&&<a className={button} href={path+"?sicht=bestellungen"}>Zurücksetzen</a>}
    </form>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-start">
      <section className={panel+" overflow-hidden"}>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-3"><h2 className="font-semibold text-base">Team-Anfragen</h2><span role="status">{number(filtered.length)} offene Anfragen</span></header>
        {!paged.length?<p className="p-4">Keine offenen eigenen oder Ihnen zugewiesenen Materialanfragen.</p>:<>
          <div className="hidden xl:grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)] gap-3 bg-[var(--surface-2)] px-4 py-2 text-xs font-semibold"><span>Anfrage</span><span>Team</span><span>Artikel</span><span>Reserviert / Bedarf</span><span>Status</span></div>
          {paged.map(r=><a key={r.id} href={href({anfrage:r.id})} aria-current={r.id===selected?.id?"true":undefined}
            className={"min-h-11 grid min-w-0 gap-2 border-b border-[var(--border)] p-4 focus-visible:outline-2 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)] xl:items-start "+(r.id===selected?.id?"bg-[var(--surface-2)]":"hover:bg-[var(--surface-2)]")}>
            <span><strong className="block">{r.title}</strong><small>#{r.id.slice(-8)} · {clock.format(new Date(r.date))}</small></span>
            <span>{r.teamName}<small className="block">{r.seasonName}</small></span><span>{r.article}</span><span className="tabular-nums">{number(r.held)} / {number(r.quantity)}</span>
            <span className="w-fit rounded-full px-2 py-1 text-xs font-semibold" data-sce-status-tone={tone(r)}>{statusLabel(r)}</span>
          </a>)}
          {pages>1&&<div className="flex justify-between items-center p-3">{current>1?<a href={href({seite:String(current-1)})} className={button}>Zurück</a>:<span/>}<span>{current} / {pages}</span>{current<pages?<a href={href({seite:String(current+1)})} className={button}>Weiter</a>:<span/>}</div>}
        </>}
      </section>
      {selected&&<section aria-label="Lager zuerst" className={panel+" overflow-hidden"}>
        <h2 className="border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 font-semibold">#{selected.id.slice(-8)} · Lager zuerst</h2>
        <div className="space-y-3 p-4"><p className="font-semibold">{selected.article} · {selected.teamName}</p>
          <dl className="divide-y divide-[var(--border)]">{([["Angefragt",selected.quantity],["Für diese Anfrage reserviert",selected.held],["Aktuell zusätzlich frei",selected.free],["Fehlmenge",selected.missing]] as const).map(([label,count])=>
              <div key={label} className="flex min-h-11 items-center justify-between gap-4"><dt>{label}</dt><dd className="font-semibold tabular-nums">{count===null?"Nicht bestätigt":number(count)+" Stück"}</dd></div>)}</dl>
          <p data-sce-status-tone={tone(selected)} className="rounded-xl p-3">{selected.status==="review"?"Artikel, Saison, Zuständigkeit oder Bestandsführung prüfen.":selected.status==="shortage"?"Fehlmenge zur Beschaffungsprüfung. Es wurde keine Bestellung ausgelöst.":"Gesamte Menge ist derzeit verfügbar; die unabhängige Freigabe prüft den Bestand erneut."}</p>
          <p className="text-xs text-[var(--text-2)]">Freier Bestand ist eine Momentaufnahme, keine zusätzliche Reservierung für diese Anfrage.</p>
          <a className="fca-button-primary min-h-11" href={"/dashboard/formulare-freigaben?item="+encodeURIComponent(selected.id)+"#desk"}>{selected.mine?"Anfrage öffnen":"Freigabe prüfen"}</a>
        </div>
      </section>}
    </div>
  </section>;
}
