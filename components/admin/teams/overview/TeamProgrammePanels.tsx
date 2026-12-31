import Link from "next/link";
import { SceMatchCard } from "@/components/sporting-activity/SceMatchCard";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import type { TeamCockpitSportingData } from "@/lib/teams/team-cockpit-sporting-data";
import TeamStandingsSummary from "@/components/admin/teams/overview/TeamStandingsSummary";

const card="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)]";
const heading="border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-base font-semibold";
const link="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--sce-primary)] hover:underline focus-visible:outline-2";

export function TeamProgrammeCapabilities({teamId,showMatches,standingsEnabled,hasMapping,canManage}:{teamId:string;showMatches:boolean;standingsEnabled:boolean;hasMapping:boolean;canManage:boolean}){
  const options=[
    {name:"Trainings",value:"Im Programm",detail:"Trainingstermine dieser Team-Saison"},
    {name:"Turniere",value:"Im Programm",detail:"Turnierteilnahmen dieser Team-Saison"},
    {name:"Spiele",value:showMatches?"Aktiv":"Aus",detail:showMatches?"Spielbetrieb":"Turnierbetrieb"},
    {name:"Liga & Tabelle",value:showMatches&&standingsEnabled&&hasMapping?"Aktiv":"Nicht verfügbar",detail:!showMatches?"Turnierbetrieb":!standingsEnabled?"Für diese Saison deaktiviert":!hasMapping?"Keine Liga-Zuordnung":"Aktuelle Liga-Zuordnung"},
  ];
  return <section aria-label="Sportangebot" className={card} data-testid="team-programme-capabilities">
    <h2 className={heading}>Sportangebot</h2>
    <dl className="divide-y divide-[var(--border)] px-4">
      {options.map(row=><div key={row.name} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3"><dt className="min-w-0 font-semibold">{row.name}<span className="block text-xs font-normal text-[var(--text-2)]">{row.detail}</span></dt><dd className="text-sm font-medium">{row.value}</dd></div>)}
    </dl>
    {canManage&&<div className="px-4"><Link prefetch={false} className={link} href={"/dashboard/teams/"+encodeURIComponent(teamId)+"/administration"}>Sportangebot verwalten</Link></div>}
  </section>;
}

export function TeamProgrammeSportingPanels({teamId,showMatches,showStandings,data,unavailable,formatConfig}:{teamId:string;showMatches:boolean;showStandings:boolean;data:TeamCockpitSportingData|null;unavailable:boolean;formatConfig:TenantFormatConfig}){
  const base="/dashboard/teams/"+encodeURIComponent(teamId);
  return <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]" data-testid="team-programme-sporting">
    <section aria-label="Resultate" className={card}>
      <h2 className={heading}>Resultate</h2>
      <div className="min-w-0 space-y-2 p-3">
        {!showMatches?<p className="text-sm text-[var(--text-2)]">Kein Spielbetrieb für diese Team-Saison.</p>:unavailable?<p role="status" className="text-sm">Resultate derzeit nicht verfügbar.</p>:!data?.results.length?<p className="text-sm text-[var(--text-2)]">Keine Resultate in dieser Saison.</p>:<ul className="space-y-2">{data.results.map(result=><li key={result.eventId} className="min-w-0"><SceMatchCard model={result.scePresentation} density="COMPACT" surface="team-summary" fmtCfg={formatConfig} linkToDetail={false}/></li>)}</ul>}
        {showMatches&&<Link prefetch={false} className={link} href={base+"/resultate"}>Alle Resultate</Link>}
      </div>
    </section>
    <section aria-label="Tabelle" className={card}>
      <h2 className={heading}>Tabelle</h2>
      {showStandings?(unavailable?<p role="status" className="p-3 text-sm">Tabelle derzeit nicht verfügbar.</p>:<TeamStandingsSummary teamId={teamId} standings={data?.standings??null}/>):<p className="p-3 text-sm text-[var(--text-2)]">Keine Ligatabelle für diese Team-Saison verfügbar.</p>}
    </section>
  </div>;
}
