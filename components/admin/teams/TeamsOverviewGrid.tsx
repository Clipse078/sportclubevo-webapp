"use client";
import TeamDirectoryAnalyticsPanel, { TeamDirectoryAnalyticsSummary, UNASSIGNED_UNIT, unitKey } from "./TeamDirectoryAnalyticsPanel";
import type { DirectoryAnalytics } from "@/lib/teams/team-directory-analytics";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, ChevronRight, Link2, Link2Off, PenLine, RotateCcw, X } from "lucide-react";
import AdminAvatar from "@/components/admin/shared/AdminAvatar";
import { SceTeamName } from "@/components/design-system/typography";

type TeamItem = {
  id: string;
  name: string;
  shortName?: string | null;
  alternativeName?: string | null;
  displayName?: string | null;
  compactName?: string | null;
  slug: string;
  category: string;
  genderGroup: string | null;
  ageGroup: string | null;
  sortOrder: number;
  isActive: boolean;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  squadCount?: number | null;
  activeSeason: {
    seasonKey: string;
    seasonName: string;
    displayName: string;
    shortName: string | null;
    status: string;
  } | null;
  competition: {
    name: string;
    shortName: string | null;
  } | null;
  providerMapping: {
    provider: string;
    isActive: boolean;
    lastSyncedAt: string;
    source: string;
  } | null;
};

type Season = { key: string; name: string; isActive: boolean };

const control = "min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm";

export function TeamSeasonPicker({ seasons, selected }: { seasons: Season[]; selected: string }) {
  const router = useRouter();
  return (
    <select className={control} aria-label="Saison" value={selected}
      onChange={event => {
        const params = new URLSearchParams({season: event.target.value});
        router.push("/dashboard/teams?" + params);
      }}>
      {seasons.map(season => (
        <option key={season.key} value={season.key}>
          {season.name}{season.isActive ? " · Aktiv" : ""}
        </option>
      ))}
    </select>
  );
}

type TeamsOverviewGridProps = {
  seasons?: Season[];
  selectedSeasonKey?: string;
  teams: TeamItem[];
  selectedSeasonName?: string;
  club?: ClubIdentity;
  analytics?: DirectoryAnalytics | null;
};

const CATEGORY_CONFIG: Record<string, { label: string; accentDot: string }> = {
  KINDERFUSSBALL: { label: "Kinderfussball", accentDot: "bg-amber-400" },
  JUNIOREN: { label: "Junioren", accentDot: "bg-blue-500" },
  FRAUEN: { label: "Frauen", accentDot: "bg-rose-500" },
  AKTIVE: { label: "Aktive", accentDot: "bg-orange-500" },
  SENIOREN: { label: "Senioren", accentDot: "bg-slate-400" },
  TRAININGSGRUPPE: { label: "Trainingsgruppe", accentDot: "bg-purple-500" },
};

/** Semantic status/meta chips for the teams directory (white-edition contrast). */
export const TEAM_DIRECTORY_META_CHIP_ACTIVE =
  "border-[var(--sce-success-border)] bg-[var(--sce-success-light)] text-[var(--sce-color-status-success)]";
export const TEAM_DIRECTORY_META_CHIP_INACTIVE =
  "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]";
export const TEAM_DIRECTORY_META_CHIP_NEUTRAL =
  "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]";
export const TEAM_DIRECTORY_META_CHIP_WARNING =
  "border-[var(--sce-warning-border)] bg-[var(--sce-warning-light)] text-[var(--sce-color-status-warning)]";

const STATUS_OPTIONS = [
  { value: "", label: "Alle Teams" },
  { value: "active", label: "Aktive Teams" },
  { value: "inactive", label: "Inaktive Teams" },
  { value: "archived", label: "Archivierte Teams" },
  { value: "unassigned", label: "Ohne Saisonzuordnung" },
  { value: "empty", label: "Ohne Kader" },
];

const PUBLICATION_OPTIONS = [
  { value: "", label: "Alle Kanäle" },
  { value: "web", label: "Website" },
  { value: "board", label: "Infoboard" },
  { value: "internal", label: "Nur intern" },
];

function teamSearchText(text: string): string {
  return text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/ß/g, "ss");
}

function getCategoryConfig(category: string) {
  return (
    CATEGORY_CONFIG[category] ?? {
      label: category,
      accentDot: "bg-slate-400",
    }
  );
}

function metaChipClass(active: boolean, tone: "default" | "warning" = "default") {
  if (tone === "warning") {
    return TEAM_DIRECTORY_META_CHIP_WARNING;
  }
  return active ? TEAM_DIRECTORY_META_CHIP_ACTIVE : TEAM_DIRECTORY_META_CHIP_INACTIVE;
}

function MetaChip({
  label,
  active,
  icon,
  title,
  tone = "default",
  testId,
  showState,
}: {
  label: string;
  active?: boolean;
  icon?: React.ReactNode;
  title?: string;
  tone?: "default" | "warning";
  testId?: string;
  showState?: boolean;
}) {
  return (
    <span
      title={title}
      data-testid={testId}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-[0.6875rem] font-medium leading-none ${metaChipClass(active ?? false, tone)}`}
    >
      {icon}
      {label}
      {active != null && showState && <span aria-hidden="true">{active ? "✓" : "–"}</span>}
      {active != null && showState && <span className="sr-only">{active ? "sichtbar" : "ausgeblendet"}</span>}
    </span>
  );
}

function ProviderMappingBadge({
  providerMapping,
}: {
  providerMapping: TeamItem["providerMapping"];
}) {
  if (!providerMapping) {
    return (
      <MetaChip
        testId="team-sync-manual"
        label="Manuell"
        icon={<PenLine className="h-3 w-3 shrink-0 opacity-80" aria-hidden />}
        tone="default"
        active={false}
      />
    );
  }

  if (!providerMapping.isActive) {
    return (
      <MetaChip
        testId="team-sync-inactive"
        label={`${providerMapping.provider} inaktiv`}
        icon={<Link2Off className="h-3 w-3 shrink-0" aria-hidden />}
        tone="warning"
        title={`Zuletzt synchronisiert: ${new Date(providerMapping.lastSyncedAt).toLocaleString("de-CH")}`}
      />
    );
  }

  return (
    <MetaChip
      testId="team-sync-active"
      label={providerMapping.provider}
      icon={<Link2 className="h-3 w-3 shrink-0" aria-hidden />}
      active
      title={`Zuletzt synchronisiert: ${new Date(providerMapping.lastSyncedAt).toLocaleString("de-CH")}`}
    />
  );
}

function TeamPublicationMeta({
  websiteVisible,
  infoboardVisible,
  providerMapping,
  active,
}: {
  active: boolean;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  providerMapping: TeamItem["providerMapping"];
}) {
  return (
    <div
      className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 @min-[900px]/teamlist:flex-nowrap"
      data-testid="team-publication-meta"
    >
      <ProviderMappingBadge providerMapping={providerMapping} />
      <span className="hidden h-3 w-px bg-[var(--border)] sm:inline" aria-hidden />
      {active ? <>
      <MetaChip label="Intern" active testId="team-publication-internal" />
      <MetaChip
        showState
        testId="team-publication-web"
        label="Web"
        title={websiteVisible ? "Website sichtbar" : "Website ausgeblendet"}
        active={websiteVisible}
        icon={<ProductDomainSceIcon name="website" size={12} />}
      />
      <MetaChip
        showState
        testId="team-publication-board"
        label="Board"
        title={infoboardVisible ? "Infoboard sichtbar" : "Infoboard ausgeblendet"}
        active={infoboardVisible}
        icon={<ProductDomainSceIcon name="infoboard" size={12} />}
      /></> : <MetaChip testId="team-publication-none" label="Keine Veröffentlichung"/>}
    </div>
  );
}

type DirectoryTeamStatus = "active" | "inactive" | "archived" | "unassigned";

/** Distinguish the stable team lifecycle from its selected seasonal placement. */
function directoryTeamStatus(team: TeamItem): DirectoryTeamStatus {
  if (!team.isActive || team.activeSeason?.status === "ARCHIVED") return "archived";
  if (!team.activeSeason) return "unassigned";
  return team.activeSeason.status === "ACTIVE" ? "active" : "inactive";
}

const directoryStatusLabels: Record<DirectoryTeamStatus, string> = {
  active: "Aktiv", inactive: "Inaktiv", archived: "Archiviert", unassigned: "Nicht zugeordnet",
};

function TeamRowStatus({ status }: { status: DirectoryTeamStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wide ${status === "active" ? TEAM_DIRECTORY_META_CHIP_ACTIVE : status === "unassigned" ? TEAM_DIRECTORY_META_CHIP_WARNING : TEAM_DIRECTORY_META_CHIP_INACTIVE}`}
      data-testid="team-row-status"
    >
      {status === "active" && <span className="h-1.5 w-1.5 rounded-full bg-[var(--sce-color-status-success)]" aria-hidden />}
      {directoryStatusLabels[status]}
    </span>
  );
}

export default function TeamsOverviewGrid({
  teams,
  selectedSeasonName,
  seasons = [],
  selectedSeasonKey = "",
  club,
  analytics,
}: TeamsOverviewGridProps) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [categoryFilter, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [visibility, setVisibility] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const metrics = useMemo(() => new Map(analytics?.ok ? analytics.teams.map(team => [team.teamId, team]) : []), [analytics]);
  const categories = useMemo(() => [...new Set(teams.map((team) => team.category))], [teams]);
  const teamSearchIndex = useMemo(() => teams.map((team) => ({
    team,
    searchable: teamSearchText([
      team.name, team.displayName, team.compactName, team.shortName, team.activeSeason?.shortName,
      team.alternativeName, team.ageGroup, team.genderGroup, getCategoryConfig(team.category).label,
      team.competition?.name, team.competition?.shortName,
    ].join(" ")),
  })), [teams]);
  const filterChips = [
    unitFilter ? { label: unitFilter === UNASSIGNED_UNIT ? "Haupteinheit prüfen" : analytics?.ok ? analytics.groups.find(group => unitKey(group.id) === unitFilter)?.name ?? "Organisation" : "Organisation", clear: () => setUnitFilter("") } : null,
    categoryFilter ? { label: getCategoryConfig(categoryFilter).label, clear: () => setCategory("") } : null,
    status ? { label: STATUS_OPTIONS.find((entry) => entry.value === status)?.label ?? status, clear: () => setStatus("") } : null,
    visibility ? { label: PUBLICATION_OPTIONS.find((entry) => entry.value === visibility)?.label ?? visibility, clear: () => setVisibility("") } : null,
  ].filter((chip) => chip !== null);
  const filtered = Boolean(query.trim() || filterChips.length);
  function reset() {
    setQuery("");
    setCategory("");
    setStatus("");
    setVisibility("");
    setUnitFilter("");
    searchRef.current?.focus();
  }
  const grouped = useMemo(() => {
    const map = new Map<string, TeamItem[]>();

    const terms = teamSearchText(query.trim()).split(/\s+/).filter(Boolean);
    for (const { team, searchable } of teamSearchIndex) {
      const metric = metrics.get(team.id);
      if (unitFilter && (!metric || (metric.unitId ? unitKey(metric.unitId) : UNASSIGNED_UNIT) !== unitFilter)) continue;
      if (categoryFilter && team.category !== categoryFilter) continue;
      const placement = directoryTeamStatus(team);
      if (["active", "inactive", "archived", "unassigned"].includes(status) && placement !== status) continue;
      if (status === "empty" && (metric?.roster ?? team.squadCount) !== 0) continue;
      if (visibility === "web" && (placement !== "active" || !team.websiteVisible)) continue;
      if (visibility === "board" && (placement !== "active" || !team.infoboardVisible)) continue;
      if (visibility === "internal" && (placement !== "active" || team.websiteVisible || team.infoboardVisible)) continue;
      if (!terms.every(term => searchable.includes(term))) continue;
      const existing = map.get(team.category) ?? [];
      existing.push(team);
      map.set(team.category, existing);
    }

    return Array.from(map.entries()).map(([category, items]) => ({
      category,
      config: getCategoryConfig(category),
      teams: items,
      activeCount: items.filter((t) => directoryTeamStatus(t) === "active").length,
    }));
  }, [teamSearchIndex, query, categoryFilter, status, visibility, unitFilter, metrics]);

  const selectedIsHistorical = seasons.some(season => season.key === selectedSeasonKey && !season.isActive);
  const squadSizes = grouped.flatMap(group => group.teams.flatMap(team =>
    team.squadCount == null ? [] : [team.squadCount]
  ));

  if (teams.length === 0) {
    return (
      <div className="sce-detail-section">
        <div className="sce-detail-section-body flex flex-col items-center justify-center gap-3 py-12 text-center">
          <p className="font-semibold text-[var(--foreground)]">
            Keine Teams gefunden
          </p>
          <p className="text-sm text-[var(--muted)]">
            {selectedSeasonName
              ? `Für die Saison „${selectedSeasonName}" sind noch keine Teams erfasst.`
              : "Noch keine Teams im System erfasst."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[75rem] space-y-5" data-testid="teams-overview-grid">
      {analytics?.ok && <TeamDirectoryAnalyticsSummary analytics={analytics}/>}
      <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-3">
          {club && <div className="flex min-w-0 items-center gap-2 font-semibold">
            <ClubCrest identity={club} density="board" decorative />
            <span className="min-w-0 text-lg [overflow-wrap:anywhere]">{club.displayName}</span>
          </div>}
          <span role="status" className="sce-count-badge">
            {grouped.reduce((sum, group) => sum + group.teams.length, 0)} von {teams.length} Teams
          </span>
          {!analytics?.ok && squadSizes.length > 0 && <span className="text-sm text-[var(--text-2)]">
            <strong className="tabular-nums text-[var(--foreground)]">{squadSizes.reduce((sum, n) => sum + n, 0).toLocaleString("de-CH")}</strong> Kaderplätze
          </span>}
          {seasons.length > 0 && <div className="w-full sm:ml-auto sm:w-64">
            <TeamSeasonPicker seasons={seasons} selected={selectedSeasonKey} />
          </div>}
        </div>
        <div className="grid min-w-0 gap-3 sm:grid-cols-3 xl:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          <div className="sce-page-search min-h-11 min-w-0 sm:col-span-3 xl:col-span-1">
            <Search aria-hidden size={16} />
            <input ref={searchRef} type="search" aria-label="Teams suchen" placeholder="Team, Kürzel, Wettbewerb" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          <select className={control} aria-label="Kategorie" value={categoryFilter} onChange={e => setCategory(e.target.value)}>
            <option value="">Alle Kategorien</option>
            {categories.map(key => <option key={key} value={key}>{getCategoryConfig(key).label}</option>)}
          </select>
          <select className={control} aria-label="Teamstatus" value={status} onChange={e => setStatus(e.target.value)}>
            {STATUS_OPTIONS.map(({value, label}) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select className={control} aria-label="Sichtbarkeit" value={visibility} onChange={e => setVisibility(e.target.value)}>
            {PUBLICATION_OPTIONS.map(({value, label}) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {filtered && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            {filterChips.map(({ label, clear }) => (
              <button
                key={label}
                type="button"
                className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
                aria-label={`Filter ${label} entfernen`}
                onClick={() => {
                  clear();
                  searchRef.current?.focus();
                }}
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
                <X size={14} className="shrink-0" aria-hidden />
              </button>
            ))}
            <button type="button" className="sce-link-primary inline-flex min-h-11 items-center gap-2 text-sm" onClick={reset}>
              <RotateCcw size={15} aria-hidden />{filterChips.length ? "Filter zurücksetzen" : "Suche zurücksetzen"}
            </button>
          </div>
        )}
      </div>
      {selectedIsHistorical && <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-2)]">Die Liste zeigt die ausgewählte Saison. Das Team-Cockpit öffnet die aktuelle Saison.</p>}
      <div className={analytics ? "grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]" : "min-w-0"}>
      <div className="@container/teamlist min-w-0 space-y-5">
      {!grouped.length && <div className="sce-gradient-paper rounded-2xl border border-[var(--border)] p-6 text-center">
        <p className="text-sm">Keine passenden Teams gefunden.</p>
      </div>}
      {grouped.map(({ category, config, teams: categoryTeams, activeCount }) => (
        <section key={category} data-testid={`team-category-${category}`}>
          <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 flex-shrink-0 rounded-full ${config.accentDot}`} />
              <h3 className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                {config.label}
              </h3>
              <span className="sce-count-badge">{categoryTeams.length}</span>
            </div>
            {activeCount < categoryTeams.length ? (
              <span className="text-xs text-[var(--muted)]">
                {activeCount} aktiv
              </span>
            ) : null}
          </div>

          <div className="sce-integrated-list overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            {categoryTeams.map((team, idx) => {
              const isLast = idx === categoryTeams.length - 1;
              const displayName = team.displayName ?? team.name;
              const compactName =
                team.compactName ?? team.shortName ?? null;
              const contextLine = team.genderGroup ? [config.label, team.genderGroup].join(" · ") : "";

              return (
                <Link
                  key={team.id}
                  href={`/dashboard/teams/${team.id}`}
                  prefetch={false}
                  data-testid={`team-directory-row-${team.id}`}
                  className={`group grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2 transition hover:bg-[var(--surface-2)]/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--sce-primary)] sm:px-4 @min-[620px]/teamlist:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] @min-[900px]/teamlist:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)_auto_auto] @min-[900px]/teamlist:gap-4 ${
                    !isLast ? "border-b border-[var(--border)]" : ""
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5" data-testid="team-row-identity">
                    {compactName && compactName !== displayName && compactName.length <= 5 ? (
                      <span title="Kurzname" className="sce-gradient-panel inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--sce-ink-on-sand)]">
                        {compactName}
                      </span>
                    ) : (
                      <AdminAvatar name={displayName || team.name} size="sm" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @min-[900px]/teamlist:flex-nowrap">
                        <SceTeamName
                          className="min-w-0 text-[0.9375rem] text-[var(--foreground)] [overflow-wrap:anywhere] @min-[900px]/teamlist:block @min-[900px]/teamlist:truncate"
                          density="STANDARD"
                          lineClamp={2}
                        >
                          {displayName}
                        </SceTeamName>
                        {selectedIsHistorical && <span className="text-xs font-medium text-[var(--text-2)]">
                          Aktuelle Saison öffnen · {seasons.find(s=>s.isActive)?.name ?? "Team-Cockpit"} →
                        </span>}
                        {compactName && compactName.length > 5 && compactName !== displayName ? (
                          <span
                            className="max-w-[8rem] truncate rounded-md border border-[var(--border)] bg-[var(--surface-2)]/80 px-1.5 py-0.5 text-[0.6875rem] font-medium text-[var(--text-2)]"
                            title="Kurzname"
                          >
                            {compactName}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="col-start-2 row-start-1 justify-self-end @min-[620px]/teamlist:col-start-3" data-testid="team-row-state">
                    <TeamRowStatus status={directoryTeamStatus(team)} />
                  </div>

                  <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-2)] @min-[620px]/teamlist:col-span-1 @min-[620px]/teamlist:col-start-2 @min-[620px]/teamlist:row-start-1 @min-[900px]/teamlist:flex-nowrap" data-testid="team-row-context">
                    {!team.activeSeason && selectedSeasonName && (
                      <span className="font-medium text-[var(--sce-primary)]">Ohne Saisonzuordnung</span>
                    )}
                    {contextLine && <span className="min-w-0 @min-[900px]/teamlist:truncate" title={contextLine}>{contextLine}</span>}
                    <span className="min-w-0 [overflow-wrap:anywhere] @min-[900px]/teamlist:truncate" title={team.competition?.name ?? "Kein Wettbewerb"}>
                      {team.competition?.name ?? "Kein Wettbewerb"}
                    </span>
                    {(metrics.has(team.id) || team.squadCount != null) && <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums">Kader {metrics.get(team.id)?.roster ?? team.squadCount}</span>}
                    {metrics.has(team.id) && <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums">Staff {metrics.get(team.id)?.staff}</span>}
                  </div>

                  <div className="col-span-2 flex min-w-0 items-center justify-between gap-2 @min-[620px]/teamlist:col-span-3 @min-[900px]/teamlist:col-span-1 @min-[900px]/teamlist:col-start-4 @min-[900px]/teamlist:row-start-1 @min-[900px]/teamlist:justify-end" data-testid="team-row-channels">
                    <TeamPublicationMeta
                      active={directoryTeamStatus(team) === "active"}
                      websiteVisible={team.websiteVisible}
                      infoboardVisible={team.infoboardVisible}
                      providerMapping={team.providerMapping}
                    />
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5 group-hover:text-[var(--sce-primary)] motion-reduce:transform-none"
                      aria-hidden
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      </div>
      {analytics && <TeamDirectoryAnalyticsPanel analytics={analytics} selected={unitFilter} select={setUnitFilter} selectChannel={setVisibility} channel={visibility}/>}
      </div>
    </div>
  );
}
