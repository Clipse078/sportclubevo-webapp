"use client";
import { ChevronDown, ChevronRight, Globe, Monitor, Users } from "lucide-react";
import { useId, useState } from "react";
import type { DirectoryAnalytics, OrganisationMetric } from "@/lib/teams/team-directory-analytics";

export const UNASSIGNED_UNIT = "unassigned";
export const unitKey = (id:string) => "org:" + id;
const number = new Intl.NumberFormat("de-CH");
const n = (value: number) => number.format(value);

type Props = {
  analytics: DirectoryAnalytics;
  selected: string;
  select: (unit: string) => void;
  selectChannel: (channel: ""|"web"|"board"|"internal") => void;
  channel: string;
  season?: string;
};

export function TeamDirectoryAnalyticsSummary({ analytics }: Pick<Props, "analytics">) {
  if (!analytics.ok) return null;
  const { totals } = analytics;
  return <dl aria-label="Saisonkennzahlen" className="grid min-w-0 grid-cols-3 gap-2">
    {[
      ["Aktive Teams",n(totals.teams)],["Kaderplätze",n(totals.roster)],["Staff-Zuweisungen",n(totals.staff)],
    ].map(([label,value])=><div key={label} className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 sm:p-3">
      <dt className="text-xs text-[var(--text-2)] [overflow-wrap:anywhere]">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums [overflow-wrap:anywhere]">{value}</dd>
    </div>)}
  </dl>;
}
function Group({ group, total, selected, select }: { group: OrganisationMetric; total: number; selected: boolean; select: () => void }) {
  const ratio=total ? Math.min(100,100*group.roster/total) : 0;
  return <button type="button" aria-pressed={selected} aria-label={group.name+" · "+n(group.roster)+" Kaderplätze · "+n(group.teams)+" Teams"}
    className={"grid min-h-11 min-w-0 w-full gap-1 rounded-lg px-2 py-2 text-left focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] "+(selected?"bg-[var(--surface-2)] ring-1 ring-[var(--sce-primary)]":"hover:bg-[var(--surface-2)]")}
    onClick={select}>
    <span className="flex min-w-0 justify-between gap-2 text-sm"><span className="min-w-0 [overflow-wrap:anywhere]">{group.name}</span>
      <strong className="shrink-0 tabular-nums">{n(group.roster)}</strong></span>
    <span aria-hidden className="h-2 overflow-hidden rounded-full bg-[var(--surface-2)]"><span className="block h-full rounded-full bg-[var(--sce-primary)]" style={{width:ratio+"%"}}/></span>
    <span className="text-xs text-[var(--text-2)]">{n(group.teams)} {group.teams===1?"Team":"Teams"} · {n(group.staff)} Staff-Zuweisungen</span>
  </button>;
}

export default function TeamDirectoryAnalyticsPanel({ analytics, selected, select, selectChannel, channel }: Props) {
  const [mobileOpen,setMobileOpen]=useState(false);
  const contentId=useId();
  if (!analytics.ok) return <p role="status" className="rounded-xl border border-[var(--border)] p-3 text-sm">
    {analytics.reason==="limit"?"Die Saisonübersicht überschreitet die Auswertungsgrenze.":"Die Saisonzuordnungen konnten nicht eindeutig ausgewertet werden."} Keine Teilzahlen angezeigt.
  </p>;
  const { totals, groups, unassigned }=analytics;
  return <aside aria-label="Saisonanalyse" className="order-first min-w-0 space-y-2 xl:order-none">
    <button type="button" aria-expanded={mobileOpen} aria-controls={contentId} onClick={()=>setMobileOpen(open=>!open)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] xl:hidden">Saisonanalyse<ChevronDown size={17} aria-hidden className={mobileOpen?"rotate-180":""}/></button>
    <div id={contentId} className={(mobileOpen?"block":"hidden")+" space-y-3 xl:block"}>
    <section aria-label="Organisation" className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between gap-2 rounded-t-xl bg-[var(--surface-2)] px-3 py-3"><h2 className="font-semibold">Organisation</h2>
        {selected && <button type="button" className="min-h-11 px-2 text-sm text-[var(--sce-primary)] underline" onClick={()=>select("")}>Alle</button>}</div>
      <div className="space-y-1 p-2">
        {groups.slice(0,12).map(group=><Group key={group.id} group={group} total={totals.roster} selected={selected===unitKey(group.id)}
          select={()=>select(selected===unitKey(group.id)?"":unitKey(group.id))}/>)}
        {groups.length>12 && <details className="px-2"><summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Weitere {groups.length-12} Einheiten</summary>
          {groups.slice(12).map(group=><Group key={group.id} group={group} total={totals.roster} selected={selected===unitKey(group.id)}
            select={()=>select(selected===unitKey(group.id)?"":unitKey(group.id))}/>)}</details>}
        {unassigned.teams>0 && <Group group={{id:UNASSIGNED_UNIT,name:"Haupteinheit prüfen",...unassigned}} total={totals.roster}
          selected={selected===UNASSIGNED_UNIT} select={()=>select(selected===UNASSIGNED_UNIT?"":UNASSIGNED_UNIT)}/>}
        {!totals.teams&&<p className="p-2 text-sm">Keine aktiven Teams in der gewählten Saison.</p>}
      </div>
      <p className="border-t border-[var(--border)] px-3 py-3 text-xs text-[var(--text-2)]">Kaderplätze, keine eindeutigen Personen · je aktives Team nur die Haupteinheit.</p>
    </section>
    <section aria-label="Kanäle" className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <h2 className="rounded-t-xl bg-[var(--surface-2)] px-3 py-3 font-semibold">Kanäle</h2>
      <div className="p-2">
        <div className="flex min-h-11 items-center gap-2 px-2 py-1 text-sm"><Users size={17} aria-hidden/><span>Intern (alle aktiven Teams)</span><strong className="ml-auto tabular-nums">{n(totals.teams)}</strong></div>
        {([{key:"web",label:"Website sichtbar",Icon:Globe,count:totals.website},{key:"board",label:"Infoboard sichtbar",Icon:Monitor,count:totals.infoboard}] as const).map(({key,label,Icon,count})=>
          <button type="button" key={key} aria-pressed={channel===key} className={"flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm focus-visible:outline-2 "+(channel===key?"bg-[var(--surface-2)] ring-1 ring-[var(--sce-primary)]":"hover:bg-[var(--surface-2)]")}
            onClick={()=>selectChannel(channel===key?"":key)}><Icon size={17} aria-hidden/><span className="min-w-0">{label}</span><strong className="ml-auto tabular-nums">{n(count)}</strong><ChevronRight size={15} aria-hidden/></button>)}
      </div>
      <p className="border-t border-[var(--border)] px-3 py-3 text-xs text-[var(--text-2)]">Trainerzugänge: {n(totals.trainerAccess)} · separat von Staff-Zuweisungen.</p>
    </section>
    </div>
  </aside>;
}
