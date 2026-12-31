import { ChevronRight, Package, Users, Boxes, ClipboardList, ShoppingCart } from "lucide-react";
import type { ComponentProps } from "react";
import { InventoryReportDownload } from "./InventoryReportDownload";
import { selectTeamInventorySeason, teamInventorySeasons, UNASSIGNED_SEASON } from "./team-season-inventory";
import type { TeamInventoryGroup, TeamInventoryResult } from "./team-inventory";

const path = "/vereinsleitung/material";
const button = "fca-button-secondary min-h-11";
const countFormat = new Intl.NumberFormat("de-CH");
const n = (value: number) => countFormat.format(value);
const day = (value: string) => value ? value.split("-").reverse().join(".") : "Ohne Frist";
const pageSize = 25;
function href(params: Record<string, string>) { return path + "?" + new URLSearchParams({ sicht: "teams", ...params }); }

export function InventoryViewNav({ teams, catalog = false, report = false, orders = false, showOrders = false, showTeams = true, supplierDraft = false, showSupplierDraft = false, teamDemand = false, showTeamDemand = false }: { teams: boolean; catalog?: boolean; report?: boolean; orders?:boolean; showOrders?:boolean; showTeams?: boolean; supplierDraft?:boolean; showSupplierDraft?:boolean; teamDemand?:boolean; showTeamDemand?:boolean }) {
  const selected = "bg-[var(--sce-color-surface-selected)] font-semibold text-[var(--sce-primary)] ring-1 ring-[var(--sce-primary)]";
  const base = "inline-flex min-h-11 items-center gap-2 rounded-xl px-4 focus-visible:outline-2";
  return <nav aria-label="Materialansichten" className="flex flex-wrap gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
    <a href={path+"?sicht=katalog"} aria-current={catalog ? "page" : undefined} className={base + (catalog ? " " + selected : "")}><Package size={17} aria-hidden/>Katalog</a>
    <a href={path} aria-current={!teams&&!catalog&&!report&&!orders&&!supplierDraft&&!teamDemand ? "page" : undefined} className={base + (!teams&&!catalog&&!report&&!orders&&!supplierDraft&&!teamDemand ? " " + selected : "")}><Boxes size={17} aria-hidden/>Bestände</a>
    {showTeams&&<a href={href({})} aria-current={teams ? "page" : undefined} className={base + (teams ? " " + selected : "")}><Users size={17} aria-hidden/>Teams</a>}
    {showOrders&&<a href={path+"?sicht=bestellungen"} aria-current={orders ? "page":undefined} className={base+(orders?" "+selected:"")}><ShoppingCart size={17} aria-hidden/>Bestellungen</a>}
    {showTeamDemand&&<a href={path+"?sicht=teambedarf"} aria-current={teamDemand?"page":undefined} className={base+(teamDemand?" "+selected:"")}><Users size={17} aria-hidden/>Teambedarf</a>}
    {showSupplierDraft&&<a href={path+"?sicht=lieferanten"} aria-current={supplierDraft?"page":undefined} className={base+(supplierDraft?" "+selected:"")}><Package size={17} aria-hidden/>Lieferantenentwürfe</a>}
    <a href={path + "?sicht=bericht"} aria-current={report ? "page" : undefined} className={base + (report ? " " + selected : "")}><ClipboardList size={17} aria-hidden/>Berichte</a>
  </nav>;
}

function Urgency({ late, soon, undated }: Pick<TeamInventoryGroup, "late" | "soon" | "undated">) {
  return <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
    {late > 0 && <span data-sce-status-tone="danger" className="rounded-full px-2 py-1 font-semibold">{n(late)} überfällig</span>}
    {soon > 0 && <span data-sce-status-tone="waiting" className="rounded-full px-2 py-1 font-semibold">{n(soon)} bald fällig</span>}
    {undated > 0 && <span className="rounded-full bg-[var(--surface-2)] px-2 py-1">{n(undated)} ohne Frist</span>}
  </div>;
}

export function TeamInventoryOverview({ result, selected = "", query = "", status = "", page = 1, bookingOpen = false,canHandover=false,season="",today="",load,cockpitPath,verifiedSeason,eligibleSeasons=[] }: {
  result: TeamInventoryResult; selected?: string; query?: string; status?: string; page?: number; bookingOpen?: boolean;canHandover?:boolean; season?:string;today?:string;cockpitPath?:string;verifiedSeason?:{id:string;name:string};eligibleSeasons?:{id:string;name:string}[];load?:ComponentProps<typeof InventoryReportDownload>["load"];
}) {
  const viewHref=(params:Record<string,string>)=>{
    if(!cockpitPath)return href(params);
    const {team:ignoredTeam,...rest}=params;void ignoredTeam;
    const search=new URLSearchParams(rest).toString();
    return cockpitPath+(search?"?"+search:"");
  };
  if (!result.ok) return <section className="rounded-2xl border border-[var(--border)] p-4" role="alert">
    <h2 className="font-semibold">Teamübersicht nicht verfügbar</h2>
    <p className="mt-1 text-sm text-[var(--text-2)]">{result.reason === "limit"
      ? "Der Bestand ist für die aktuelle Übersicht zu gross. Es werden keine unvollständigen Zahlen angezeigt."
      : "Der Bestand enthält widersprüchliche Angaben. Bitte den Artikelbestand prüfen."}</p>
    <a className={button + " mt-3"} href={path}>Zum Artikelbestand</a>
  </section>;
  const fullGroup = selected ? result.groups.find(t => t.id === selected) : undefined;
  const group = fullGroup ? selectTeamInventorySeason(fullGroup,season,today,verifiedSeason?.id) : undefined;
  if (selected && !fullGroup) return <section className="rounded-2xl border border-[var(--border)] p-4" role="alert">
    <h2 className="font-semibold">Team nicht verfügbar</h2><a className={button + " mt-3"} href={viewHref({})}>{cockpitPath?"Neu laden":"Alle Teams"}</a>
  </section>;
  if (fullGroup && !group) return <section role="alert" className="space-y-3"><p>Saison nicht verfügbar. Bitte Auswahl prüfen.</p><a href={viewHref({team:fullGroup.id})} className={button}>Alle Saisons</a></section>;
  const seasons=fullGroup?teamInventorySeasons(fullGroup):[];
  if(fullGroup)for(const s of eligibleSeasons)if(!seasons.some(([id])=>id===s.id))seasons.push([s.id,s.name]);
  if(verifiedSeason&&season===verifiedSeason.id&&!seasons.some(([id])=>id===season))seasons.push([verifiedSeason.id,verifiedSeason.name]);
  const sourceSeason=season&&season!==UNASSIGNED_SEASON?season:"";
  const batchParams:Record<string,string>=group?{batch:"1",team:group.id,...(sourceSeason?{saison:sourceSeason}:{})}:{};
  const statusOptions = [
    ["out", "Mit Material"], ["empty", "Ohne Material"], ["late", "Überfällig"],
    ["soon", "Bald fällig"], ["undated", "Ohne Frist"],
  ] as const;
  const filter = statusOptions.find(([key]) => key === status)?.[0];
  const search = query.toLocaleLowerCase("de-CH");
  const listParams: Record<string, string> = {};
  if (query) listParams.q = query;
  if (filter) listParams.status = filter;
  const filteredTeams = group ? [] : result.groups.filter(team => {
    if (!team.name.toLocaleLowerCase("de-CH").includes(search)) return false;
    if (!filter) return true;
    if (filter === "empty") return team.quantity === 0;
    if (filter === "out") return team.quantity > 0;
    return team[filter] > 0;
  });
  const matches = group ? group.items : filteredTeams;
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  const paging = { ...listParams, ...(group ? { team: group.id, ...(season?{saison:season}:{}) } : {}) };
  const position = (current - 1) * pageSize;
  return <section aria-label="Team-Material" className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
    {group ? <div className="flex flex-wrap items-center justify-between gap-2">
      <div>{!cockpitPath&&<a href={href(listParams)} className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--sce-primary)]">← {query || filter ? "Zur Trefferliste" : "Alle Teams"}</a>}
        <h2 className="text-lg font-semibold">{cockpitPath?"Material":group.name}</h2>
        <p className="text-sm text-[var(--text-2)]">{n(group.items.length)} Artikel · {n(group.quantity)} Stück ausgegeben{!group.isActive && " · Inaktives Team"}</p>
        <Urgency {...group}/></div>
      <div className="flex flex-wrap gap-2">
        {!bookingOpen&&!season&&group.isActive&&<a href={path+"?"+new URLSearchParams({batch:"1",team:group.id})} className={button}>Sammelausgabe</a>}
        {!bookingOpen&&(!season||sourceSeason)&&group.items.some(item=>!item.sample&&item.quantity>0)&&<a href={path+"?"+new URLSearchParams({...batchParams,modus:"ruecknahme"})} className={button}>Rücknahme / Abgleich</a>}
        {!bookingOpen&&(!season||sourceSeason)&&canHandover&&group.isActive&&group.items.some(item=>!item.sample&&item.quantity>0)&&<a href={path+"?"+new URLSearchParams({...batchParams,modus:"uebergabe"})} className={button}>Übergabe / Saisonwechsel</a>}
        <a href={cockpitPath?href({team:group.id}):path} className={button}>{cockpitPath?"Materialverwaltung öffnen":"Zum Artikelbestand"}</a>
      </div>
    </div> : <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-base font-semibold">{n(result.groups.length)} Teams · {n(result.groups.filter(t => t.quantity > 0).length)} mit Material</h2>
        <p className="text-sm text-[var(--text-2)]">Offene Team-Ausgaben, saisonübergreifend</p></div>
      <form aria-label="Teams filtern" action={path} method="get" className="flex w-full min-w-0 max-w-full flex-wrap gap-2 sm:w-auto">
        <input type="hidden" name="sicht" value="teams"/>
        <input aria-label="Team suchen" type="search" name="q" defaultValue={query} maxLength={100} placeholder="Team suchen" className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3"/>
        <select aria-label="Materialstatus" name="status" defaultValue={filter ?? ""} className="min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm focus-visible:outline-2">
          <option value="">Alle Status</option>
          {statusOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <button className={button}>Suchen</button>
        {(query || filter) && <a className={button} href={href({})}>Zurücksetzen</a>}
      </form>
    </div>}
    {group&&fullGroup&&!bookingOpen&&today&&<div className="flex min-w-0 max-w-full flex-wrap items-end gap-2">
      <form action={cockpitPath??path} method="get" className="flex flex-wrap items-end gap-2">
        {!cockpitPath&&<><input type="hidden" name="sicht" value="teams"/><input type="hidden" name="team" value={group.id}/>{Object.entries(listParams).map(([key,value]) => <input key={key} type="hidden" name={key} value={value}/>)}</>}
        <label className="grid min-w-0 max-w-full gap-1 text-xs font-medium">Saison
          <select name="saison" defaultValue={season} className="min-h-11 min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm">
            <option value="">Alle Saisons</option>{seasons.map(([id,label])=><option key={id} value={id}>{label}</option>)}
            <option value={UNASSIGNED_SEASON}>Ohne gültige Saisonzuordnung</option>
          </select></label><button className={button}>Anzeigen</button>
      </form>
      {load&&<InventoryReportDownload load={load} disabled={!group.items.length}/>}
      <p className="w-full text-xs text-[var(--text-2)]">Aktuelle offene Ausgaben; keine historischen Bestände. Export ohne Verantwortliche.</p>
    </div>}
    {!group && result.unresolvedQuantity > 0 && <p role="status" data-sce-status-tone="waiting" className="rounded-xl p-3 text-sm">
      {n(result.unresolvedQuantity)} Stück sind einem nicht verfügbaren Team zugeordnet. <a href={path + "?bestand=out"} className="font-semibold underline">Ausleihen prüfen</a>
    </p>}
    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between bg-[var(--surface-2)] px-4 py-3">
        <h3 className="font-semibold">{group ? "Ausgegebenes Material" : "Teams"} · {n(matches.length)}</h3>
      </div>
      {!matches.length && <p role="status" className="p-4 text-sm text-[var(--text-2)]">{group ? "Dieses Team hat aktuell kein Material ausgeliehen." : "Keine Teams in dieser Ansicht."}</p>}
      {group ? group.items.slice(position, position + pageSize).map(item => <a key={item.id}
        href={path + "?" + new URLSearchParams({ item: item.id, sicht: "teams", team: group.id }) + "#ausleihen"}
        className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-[var(--border)] px-4 py-3 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]">
        <div className="min-w-0"><strong>{item.title}</strong><p className="text-xs text-[var(--text-2)]">{[item.sample && "Testartikel", item.category, item.location].filter(Boolean).join(" · ")}</p></div>
        <div className="min-w-0 col-start-1 row-start-2 md:col-start-2 md:row-start-1">
          <Urgency {...item}/>
          {item.custody?.map(a=><p key={a.id} className="text-xs text-[var(--text-2)]">{a.season} · {a.custodian} · {n(a.quantity)} Stk. · {day(a.due)}</p>)}
          {Boolean(item.legacyQuantity)&&<p className="text-xs" data-sce-status-tone="waiting">{n(item.legacyQuantity!)} Stk. ohne Saisonzuordnung</p>}
          <p className="text-xs text-[var(--text-2)]">{item.dates.slice(0, 2).map(([d, q]) => n(q) + " · " + day(d)).join(" / ")}{item.dates.length > 2 && " · +" + (item.dates.length - 2) + " Fristen"}</p>
        </div>
        <div className="col-start-2 row-span-2 row-start-1 flex items-center gap-2 tabular-nums md:col-start-3 md:row-span-1"><strong>{n(item.quantity)} Stk.</strong><ChevronRight size={17} aria-hidden/></div>
      </a>) : filteredTeams.slice(position, position + pageSize).map(team => <a key={team.id}
        href={href({ ...listParams, team: team.id })} className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-[var(--border)] px-4 py-3 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]">
        <div className="min-w-0"><strong>{team.name}</strong>{!team.isActive && <p className="text-xs text-[var(--text-2)]">Inaktiv</p>}</div>
        <div className="col-start-1 row-start-2 min-w-0 md:col-start-2 md:row-start-1"><Urgency {...team}/>{!team.quantity && <span className="text-xs text-[var(--text-2)]">Kein Material ausgegeben</span>}</div>
        <div className="col-start-2 row-span-2 row-start-1 flex items-center gap-2 md:col-start-3 md:row-span-1"><span className="text-right text-xs tabular-nums"><strong className="block text-sm">{n(team.quantity)} Stk.</strong>{n(team.items.length)} Artikel</span><ChevronRight size={17} aria-hidden/></div>
      </a>)}
    </div>
    {pages > 1 && <nav aria-label="Team-Material Seiten" className="flex flex-wrap items-center justify-between gap-2">
      {current > 1 ? <a className={button} href={viewHref({ ...paging, seite: String(current - 1) })}>Zurück</a> : <span/>}
      <span className="text-sm tabular-nums">{n(position + 1)}–{n(Math.min(position + pageSize, matches.length))} von {n(matches.length)}</span>
      {current < pages ? <a className={button} href={viewHref({ ...paging, seite: String(current + 1) })}>Weiter</a> : <span/>}
    </nav>}
  </section>;
}
