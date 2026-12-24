export const COMPETITION_TYPE_LABELS: Record<string, string> = {
  LEAGUE: "Liga",
  CUP: "Cup",
  TOURNAMENT_SERIES: "Turnierserie",
  OTHER: "Sonstige",
};

export const GENDER_LABELS: Record<string, string> = {
  MALE: "Herren",
  FEMALE: "Frauen",
  MIXED: "Mixed",
};

export function competitionDirectoryFilters(
  rawSeason?: string | null,
  type?: string | null,
  gender?: string | null,
) {
  const season = Number(rawSeason);
  return {
    externalSeasonId: Number.isInteger(season) && season > 0 && season <= 2147483647 ? season : undefined,
    competitionType: type === "LEAGUE" || type === "CUP" || type === "TOURNAMENT_SERIES" || type === "OTHER" ? type : undefined,
    gender: gender === "MALE" || gender === "FEMALE" || gender === "MIXED" ? gender : undefined,
  } as const;
}
