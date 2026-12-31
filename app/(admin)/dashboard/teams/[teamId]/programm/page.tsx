import { auth } from "@/auth";
import { Suspense } from "react";
import Link from "next/link";
import { TeamProgrammeCapabilities, TeamProgrammeSportingPanels } from "@/components/admin/teams/overview/TeamProgrammePanels";
import { getTeamCockpitSportingData, type TeamCockpitSportingData } from "@/lib/teams/team-cockpit-sporting-data";
import type { TeamCockpitTeam } from "@/lib/teams/team-cockpit-layout";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import { resolveTeamProgrammeWorkspace } from "@/lib/teams/team-programme-workspace";
import type { ProgrammeActivityKind } from "@/lib/programme-engine/types";
import ProgrammeViewSwitcher from "@/components/programme/ProgrammeViewSwitcher";
import ProgrammeListeView from "@/components/programme/ProgrammeListeView";
import ProgrammeCalendarView from "@/components/programme/ProgrammeCalendarView";
import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { queryProgramme } from "@/lib/programme-engine/query-programme";
import {
  buildProgrammeHref,
  programmeFiltersFromUrlState,
} from "@/lib/programme-engine/programme-url";
import { formatMonthLabel } from "@/lib/matchcenter/month-range";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";

type Props = {
  params: Promise<{ teamId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const BASE = (teamId: string) => `/dashboard/teams/${teamId}/programm`;

export default async function TeamProgrammePage({ params, searchParams }: Props) {
  const { teamId } = await params;
  const { tenantId, tenant, team, canManage } = await requireTeamCockpitAccess(teamId);

  const session = await auth();
  if (!session?.user?.id) {
    return null;
  }

  const teamSeasonId = team.currentTeamSeasonId;
  if (!teamSeasonId) {
    return (
      <p className="text-sm text-[var(--muted)]" data-testid="team-programme-no-season">
        Keine aktive Saison — Programm ist ohne Team-Saison nicht verfügbar.
      </p>
    );
  }

  const activeSeason=team.teamSeasons.find(entry=>entry.id===teamSeasonId);
  const showMatches = team.currentSeasonPublication?.tournamentOnly !== true && activeSeason?.tournamentOnly !== true;
  const standingsEnabled=team.currentSeasonPublication?.standingsEnabled!==false && activeSeason?.standingsEnabled!==false;
  const hasMapping=team.currentSeasonSfvMapping!=null;
  const showStandings=showMatches&&standingsEnabled&&hasMapping;
  const rawParams = (await searchParams) ?? {};
  const timeZone = tenant.timezone ?? "Europe/Zurich";
  const locale = tenant.locale ?? "de-CH";
  const now = new Date();
  const {state:urlState,month:monthWindow,currentMonth,range,allowedKinds,unavailableFilter}=resolveTeamProgrammeWorkspace(rawParams,now,timeZone,showMatches);

  const { platform, tenant: tenantPerms } = await getRequestEffectivePermissions(
    session.user.id,
    tenantId,
  );
  const permissionKeys = [...platform, ...tenantPerms];
  const tenantLogoUrl = await getTenantClubCrestUrlCached(tenantId);

  const result = await queryProgramme({
    tenantId,
    timeZone,
    now,
    userId: session.user.id,
    permissionKeys,
    tenantClubName: tenant.name,
    tenantLogoUrl,
    ...range,
    scope: {
      kind: "TEAM",
      teamId: team.id,
      teamSeasonId,
      orgUnitId: team.orgUnitId ?? null,
      showMatches,
    },
    filters: programmeFiltersFromUrlState(urlState),
  });

  const fmtCfg = { locale, timezone: timeZone };
  const basePath = BASE(teamId);

  const previousMonthHref = buildProgrammeHref(basePath, urlState, {
    view: "kalender",
    month: monthWindow.previousParam,
  });
  const nextMonthHref = buildProgrammeHref(basePath, urlState, {
    view: "kalender",
    month: monthWindow.nextParam,
  });
  const todayHref = buildProgrammeHref(basePath, urlState, {
    view: "kalender",
    month: currentMonth,
  });

  return (
    <div className="space-y-4" data-testid="team-programme-workspace">
      <div className="flex flex-wrap items-center gap-3">
        <ProgrammeViewSwitcher basePath={basePath} urlState={urlState} />
        <nav aria-label="Aktivitäten filtern" className="flex flex-wrap gap-1">
          {([{kind:null,label:"Alle Aktivitäten"},...allowedKinds.map(kind=>({kind,label:({TRAINING:"Trainings",MATCH:"Spiele",TOURNAMENT:"Turniere",CLUB_EVENT:"Veranstaltungen"} satisfies Record<ProgrammeActivityKind,string>)[kind]}))]).map(({kind,label})=>{
            const selected=kind===null?urlState.activityKinds.length===0:urlState.activityKinds.length===1&&urlState.activityKinds[0]===kind;
            return <Link key={kind??"all"} prefetch={false} aria-current={selected?"page":undefined}
              href={buildProgrammeHref(basePath,urlState,{activityKinds:kind?[kind]:[]})} className={"inline-flex min-h-11 items-center rounded-lg border px-3 text-sm focus-visible:outline-2 "+(selected?"border-[var(--sce-primary)] font-semibold bg-[var(--surface-2)]":"border-[var(--border)]")}>{label}</Link>;
          })}
        </nav>
      </div>
      {unavailableFilter&&<p role="status" className="text-sm text-[var(--text-2)]">Der gewählte Aktivitätstyp ist für diese Saison nicht verfügbar. Die erlaubten Aktivitäten werden angezeigt.</p>}
      {urlState.view==="liste"&&<nav aria-label="Programmzeitraum" className="flex flex-wrap items-center gap-2 text-sm">
        <Link className="fca-button-secondary min-h-11" prefetch={false} href={buildProgrammeHref(basePath,urlState,{month:monthWindow.previousParam})}>Vorheriger Monat</Link>
        <span className="font-medium">{urlState.month?formatMonthLabel(monthWindow,locale,timeZone):"Kommende Termine"}</span>
        <Link className="fca-button-secondary min-h-11" prefetch={false} href={buildProgrammeHref(basePath,urlState,{month:currentMonth})}>Dieser Monat</Link>
        <Link className="fca-button-secondary min-h-11" prefetch={false} href={buildProgrammeHref(basePath,urlState,{month:monthWindow.nextParam})}>Nächster Monat</Link>
        <Link className="fca-button-secondary min-h-11" prefetch={false} href={buildProgrammeHref(basePath,urlState,{month:undefined,temporal:"upcoming"})}>Alle kommenden Termine</Link>
      </nav>}
      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <section aria-label="Programm" className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <h2 className="mb-3 text-base font-semibold">Programm · {result.items.length} Einträge</h2>

      {urlState.view === "kalender" ? (
        <ProgrammeCalendarView
          key={monthWindow.param}
          items={result.items}
          initialDayKey={monthWindow.param!==currentMonth?monthWindow.param+"-01":undefined}
          monthParam={monthWindow.param}
          timeZone={timeZone}
          fmtCfg={fmtCfg}
          previousMonthHref={previousMonthHref}
          nextMonthHref={nextMonthHref}
          todayHref={todayHref}
        />
      ) : (
        <ProgrammeListeView items={result.items} fmtCfg={fmtCfg} timeZone={timeZone} filtersActive={urlState.activityKinds.length>0} />
      )}
      </section>
      <TeamProgrammeCapabilities teamId={team.id} showMatches={showMatches} standingsEnabled={standingsEnabled} hasMapping={hasMapping} canManage={canManage}/>
      </div>
      <Suspense fallback={<p role="status" className="text-sm text-[var(--text-2)]">Resultate und Tabelle werden geladen …</p>}>
        <SportingPanels team={team} tenantId={tenantId} tenantName={tenant.name} tenantLogoUrl={tenantLogoUrl} now={now} showMatches={showMatches} showStandings={showStandings} formatConfig={fmtCfg}/>
      </Suspense>
    </div>
  );
}

async function SportingPanels({team,tenantId,tenantName,tenantLogoUrl,now,showMatches,showStandings,formatConfig}:{team:TeamCockpitTeam;tenantId:string;tenantName:string;tenantLogoUrl?:string|null;now:Date;showMatches:boolean;showStandings:boolean;formatConfig:TenantFormatConfig}){
  const season=team.teamSeasons.find(entry=>entry.id===team.currentTeamSeasonId);
  let data:TeamCockpitSportingData|null=null;
  let unavailable=false;
  if(showMatches&&season){
    try{
      data=await getTeamCockpitSportingData({
        tenantId,tenantClubName:tenantName,tenantLogoUrl,timezone:formatConfig.timezone??undefined,teamId:team.id,teamSeasonId:season.id,
        seasonKey:season.season.key,teamDisplayName:team.displayName??team.name,teamShortName:team.shortName,
        canonicalCompetition:team.competition?{name:team.competition.name??"",shortName:team.competition.shortName}:null,
        sfvMapping:team.currentSeasonSfvMapping,now,limits:{nextMatches:0,results:3},includeStandings:showStandings,
      });
    }catch{unavailable=true;}
  }
  return <TeamProgrammeSportingPanels teamId={team.id} showMatches={showMatches} showStandings={showStandings} data={data} unavailable={unavailable} formatConfig={formatConfig}/>;
}
