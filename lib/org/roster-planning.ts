export type PlanningTeam = { id: string; teamId?: string; name: string; ageGroup: string | null };
export type PlanningPerson = { id: string; name: string; imageUrl: string | null };
export type PlanningRow = PlanningPerson & {
  current: string[];
  upcoming: string[];
  blockedGroups: string[];
  // undefined = not checked (older schema); null = no valid primary mark.
  currentPrimary?: string | null;
  upcomingPrimary?: string | null;
};
export type PlanningSeason = { id: string; name: string; start: number; end: number; active: boolean };
export const PLANNED_ROSTER_STATUSES = ["ACTIVE", "INJURED", "ABSENT"] as const;
export type PlannedRosterStatus = typeof PLANNED_ROSTER_STATUSES[number];
export const PLANNED_ROSTER_STATUS_LABELS: Record<PlannedRosterStatus, string> = {
  ACTIVE: "Aktiv", INJURED: "Verletzt", ABSENT: "Abwesend",
};
export function isPlannedRosterStatus(value: unknown): value is PlannedRosterStatus {
  return typeof value === "string" && (PLANNED_ROSTER_STATUSES as readonly string[]).includes(value);
}
export type RosterProposal = { personId: string; teamSeasonId: string; secondaryTeamSeasonId?: string; status?: PlannedRosterStatus };
export type RosterDraft = { revision: number; proposals: RosterProposal[]; hiddenCount?: number };
export const ROSTER_PUBLISH_BATCH = 25;
export type PublishRosterDraftResult = { ok: true; revision: number; published: RosterProposal[] } | { ok: false; message: string };
export type SaveRosterDraftResult = { ok: true; revision: number } | { ok: false; message: string };

export function planningSeasons(seasons: readonly PlanningSeason[], from?: string, to?: string) {
  const current = seasons.find(season => season.id === from)
    ?? seasons.find(season => season.active) ?? seasons[0];
  const choices = current ? seasons.filter(season => season.start > current.start)
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id)) : [];
  return { current, upcoming: choices.find(season => season.id === to) ?? choices[0], choices };
}

export function placementStatus(ids: readonly string[], primary: string | null | undefined) {
  const unique = Array.from(new Set(ids));
  const known = primary !== undefined;
  const validPrimary = primary && unique.includes(primary) ? primary : null;
  return {
    primary: validPrimary,
    additional: validPrimary ? unique.filter(id => id !== validPrimary) : [],
    needsReview: unique.length > 1 && !validPrimary,
    known,
  };
}

export function proposalConflict(row: PlanningRow, team: PlanningTeam) {
  if (!row.current.length) return "Keine Zuordnung in der Ausgangssaison";
  if (row.upcoming.includes(team.id)) return "Bereits im Zielteam";
  if (row.upcoming.length) return "Bereits einem anderen Zielteam zugeordnet";
  if (row.blockedGroups.includes(team.ageGroup ?? "")) return "Jahrgang für dieses Team prüfen";
  return "";
}

export function projectRoster(rows: readonly PlanningRow[], teams: readonly PlanningTeam[], proposals: ReadonlyMap<string, string>, secondary: ReadonlyMap<string, string> = new Map()) {
  const targets = new Map(teams.map(team => [team.id, team]));
  const counts = new Map(teams.map(team => [team.id, { current: 0, proposed: 0 }]));
  for (const row of rows) {
    for (const teamId of new Set(row.upcoming)) {
      const total = counts.get(teamId);
      if (total) total.current++;
    }
    const target = targets.get(proposals.get(row.id) ?? "");
    if (target && !proposalConflict(row, target)) {
      counts.get(target.id)!.proposed++;
      const additional = targets.get(secondary.get(row.id) ?? "");
      if (additional && additional.id !== target.id && !proposalConflict(row, additional)) counts.get(additional.id)!.proposed++;
    }
  }
  return counts;
}
