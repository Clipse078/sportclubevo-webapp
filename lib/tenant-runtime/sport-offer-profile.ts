import { knownTenantSport, SPORT_CATEGORY_LABELS } from "./sport-profile";

export function sportProfileLabel(sport: string | null | undefined): string {
  const known = knownTenantSport(sport ?? null);
  return known ? SPORT_CATEGORY_LABELS[known] : "Sportneutral";
}

/** Suggestions, not entitlements: never retroactively change a team or publish content. */
export function recommendedStandings(sport: string | null | undefined, participation: string | null, tournamentOnly: boolean): boolean {
  return !tournamentOnly && participation === "COMPETITION" && knownTenantSport(sport ?? null) === "FOOTBALL";
}

export type SportOfferPreset = "training" | "tournament" | "league";
export function sportOfferPreset(sport: string | null | undefined, preset: SportOfferPreset) {
  const participationType = preset === "training" ? "TRAINING" as const : "COMPETITION" as const;
  const tournamentOnly = preset === "tournament";
  return { participationType, tournamentOnly, standingsEnabled: recommendedStandings(sport, participationType, tournamentOnly) };
}

export function effectiveSportOffer(input: {
  hasSeason: boolean;
  tournamentOnly?: boolean;
  standingsEnabled?: boolean;
  hasLeagueProvider: boolean;
}) {
  const showMatches = input.hasSeason && input.tournamentOnly !== true;
  const standingsReason = !input.hasSeason ? "no-season"
    : input.tournamentOnly ? "tournament"
    : input.standingsEnabled === false ? "disabled"
    : !input.hasLeagueProvider ? "no-provider" : "available";
  return { showMatches, showStandings: standingsReason === "available", standingsReason } as const;
}

export const STANDINGS_REASON_LABELS = {
  "no-season": "Keine Team-Saison",
  tournament: "Turnierbetrieb · Einzelspiele und Rangliste ausgeblendet",
  disabled: "Rangliste in dieser Saison deaktiviert",
  "no-provider": "Rangliste erlaubt · gültige Liga-Datenquelle fehlt",
  available: "Rangliste verfügbar · gültige Liga-Datenquelle",
} as const;
