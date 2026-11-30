import type { SfvMatchDayBenchPlayer, SfvMatchDayPlayer } from "@/lib/integrations/sfv/match-spieldetails-types";
import type { SfvSpieldetailsPersonRow } from "./sfv-spieldetails-presentation";

export type SfvSpieldetailsRosterBucket =
  | "starters"
  | "substitutes"
  | "trainers"
  | "no_participation"
  | "lineup";

export type SfvSpieldetailsRosterGroup = {
  bucket: SfvSpieldetailsRosterBucket;
  title: string;
  rows: SfvSpieldetailsPersonRow[];
};

function normalizedRoleHints(...parts: Array<string | null | undefined>): string {
  return parts
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ")
    .trim()
    .toLowerCase();
}

export function isLeadershipOrCaptainRole(...parts: Array<string | null | undefined>): boolean {
  return /kapitän|captain|führung|spielerfuehrung|spielerführung/.test(normalizedRoleHints(...parts));
}

export function classifyBenchRoleBucket(
  roleCategoryName: string | null,
  eventTypeName: string | null,
): SfvSpieldetailsRosterBucket {
  const label = normalizedRoleHints(roleCategoryName, eventTypeName);
  if (label.length === 0) return "lineup";
  if (/trainer|coach|betreuer|offiziell|offizielle/.test(label)) return "trainers";
  if (/kein einsatz|nicht im kader|ohne einsatz/.test(label)) return "no_participation";
  if (isLeadershipOrCaptainRole(roleCategoryName, eventTypeName)) return "lineup";
  if (/ersatz|bank|reserve|substitut/.test(label)) return "substitutes";
  return "lineup";
}

/** Confirmed starters played from kickoff with recorded minutes. */
export function isConfirmedStarterPlayer(player: SfvMatchDayPlayer): boolean {
  return player.playFromMinute === 0 && player.totalPlayTime > 0;
}

function hasPlayerRoleContext(player: SfvMatchDayPlayer): boolean {
  return Boolean(player.assignmentRoleName?.trim() || player.positionName?.trim());
}

/**
 * Substitutes on GET …/players — SFV exposes `playFromMinute` / `totalPlayTime`, but SCE has
 * not verified that a positive `playFromMinute` always means bench substitute (e.g. Captain rows
 * can carry non-zero values). Only bucket as Ersatz when minutes and role context are consistent.
 */
export function isVerifiedSubstitutePlayer(player: SfvMatchDayPlayer): boolean {
  if (!(player.totalPlayTime > 0 && player.playFromMinute > 0)) return false;
  if (isLeadershipOrCaptainRole(player.assignmentRoleName, player.positionName)) return false;
  if (!hasPlayerRoleContext(player)) return false;
  return true;
}

/** Classify a Player row from GET …/players — SFV minutes drive Startelf vs Ersatz. */
export function classifyPlayerRosterBucket(player: SfvMatchDayPlayer): SfvSpieldetailsRosterBucket {
  if (isConfirmedStarterPlayer(player)) return "starters";
  if (isVerifiedSubstitutePlayer(player)) return "substitutes";
  if (player.totalPlayTime === 0) return "no_participation";
  return "lineup";
}

function normalizeRosterPersonKey(displayName: string): string {
  return displayName.trim().toLowerCase();
}

export function bucketTitle(bucket: SfvSpieldetailsRosterBucket): string {
  switch (bucket) {
    case "starters":
      return "Startelf";
    case "substitutes":
      return "Ersatz";
    case "trainers":
      return "Trainerteam";
    case "no_participation":
      return "Kein Einsatz";
    default:
      return "Aufstellung";
  }
}

const BUCKET_ORDER: SfvSpieldetailsRosterBucket[] = [
  "starters",
  "substitutes",
  "lineup",
  "no_participation",
  "trainers",
];

export function groupSpieldetailsRosterForSide(input: {
  starters: SfvSpieldetailsPersonRow[];
  bench: SfvSpieldetailsPersonRow[];
  rawPlayers: SfvMatchDayPlayer[] | null;
  rawBench: SfvMatchDayBenchPlayer[] | null;
  side: "HOME" | "AWAY";
}): SfvSpieldetailsRosterGroup[] {
  const sideStarters = input.starters.filter((row) => row.side === input.side);
  const sideBench = input.bench.filter((row) => row.side === input.side);

  const buckets = new Map<SfvSpieldetailsRosterBucket, SfvSpieldetailsPersonRow[]>();
  const playerFeedKeys = new Set<string>();
  const push = (bucket: SfvSpieldetailsRosterBucket, row: SfvSpieldetailsPersonRow) => {
    const list = buckets.get(bucket) ?? [];
    list.push(row);
    buckets.set(bucket, list);
  };

  if (input.rawPlayers) {
    for (const player of input.rawPlayers.filter((row) =>
      row.isHomeTeam ? input.side === "HOME" : input.side === "AWAY",
    )) {
      const display = sideStarters.find(
        (row) => row.jerseyNumber === player.jerseyNumber && row.displayName,
      );
      const row =
        display ??
        ({
          jerseyNumber: player.jerseyNumber > 0 ? player.jerseyNumber : null,
          displayName:
            [player.firstname, player.name, player.secondName].filter(Boolean).join(" ").trim() ||
            "Unbekannt",
          roleLabel: player.assignmentRoleName ?? player.positionName ?? null,
          side: input.side,
        } satisfies SfvSpieldetailsPersonRow);

      const bucket = classifyPlayerRosterBucket(player);
      push(bucket, row);
      if (bucket === "starters" || bucket === "substitutes") {
        playerFeedKeys.add(normalizeRosterPersonKey(row.displayName));
      }
    }
  } else {
    for (const row of sideStarters) {
      push("starters", row);
    }
  }

  if (input.rawBench) {
    for (const benchRow of input.rawBench) {
      if (benchRow.isHomeTeam ? input.side !== "HOME" : input.side !== "AWAY") continue;
      const name = benchRow.personName?.trim() || "";
      const mapped =
        sideBench.find((row) => row.displayName === name) ??
        ({
          jerseyNumber: null,
          displayName: name || "Unbekannt",
          roleLabel: benchRow.roleCategoryName ?? benchRow.eventTypeName ?? null,
          side: input.side,
        } satisfies SfvSpieldetailsPersonRow);
      const benchBucket = classifyBenchRoleBucket(benchRow.roleCategoryName, benchRow.eventTypeName);
      if (
        benchBucket === "substitutes" &&
        playerFeedKeys.has(normalizeRosterPersonKey(mapped.displayName))
      ) {
        continue;
      }
      push(benchBucket, mapped);
    }
  } else {
    for (const row of sideBench) {
      push(classifyBenchRoleBucket(row.roleLabel, null), row);
    }
  }

  return BUCKET_ORDER.filter((bucket) => (buckets.get(bucket)?.length ?? 0) > 0).map((bucket) => ({
    bucket,
    title: bucketTitle(bucket),
    rows: buckets.get(bucket) ?? [],
  }));
}