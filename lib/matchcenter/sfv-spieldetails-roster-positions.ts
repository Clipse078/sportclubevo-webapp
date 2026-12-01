import type { SfvSpieldetailsPersonRow, SfvSpieldetailsRosterGroup } from "./sfv-spieldetails-presentation";

export type SpieldetailsPositionLine =
  | "tor"
  | "abwehr"
  | "mittelfeld"
  | "angriff"
  | "unknown";

export type SpieldetailsPositionGroup = {
  line: SpieldetailsPositionLine;
  title: string;
  rows: SfvSpieldetailsPersonRow[];
};

const LINE_ORDER: SpieldetailsPositionLine[] = [
  "tor",
  "abwehr",
  "mittelfeld",
  "angriff",
  "unknown",
];

const LINE_TITLES: Record<SpieldetailsPositionLine, string> = {
  tor: "Tor",
  abwehr: "Abwehr",
  mittelfeld: "Mittelfeld",
  angriff: "Angriff",
  unknown: "Position unklar",
};

export function mapMatchPositionToLine(
  positionName: string | null | undefined,
  assignmentRoleName: string | null | undefined,
): SpieldetailsPositionLine {
  const label = [positionName, assignmentRoleName]
    .filter((part) => typeof part === "string" && part.trim().length > 0)
    .join(" ")
    .trim()
  .toLowerCase();

  if (label.length === 0) return "unknown";
  if (/\b(tor|torwart|goalkeeper|keeper|tw)\b/.test(label)) return "tor";
  if (/\b(abwehr|verteid|defens|libero|cb|fb)\b/.test(label)) return "abwehr";
  if (/\b(mittelfeld|midfield|zentral|dm|am|lm|rm|cm)\b/.test(label)) return "mittelfeld";
  if (/\b(angriff|sturm|forwards|striker|flügel|fluegel|winger)\b/.test(label)) return "angriff";
  return "unknown";
}

export function groupStarterRowsByMatchPosition(
  starterRows: SfvSpieldetailsPersonRow[],
): SpieldetailsPositionGroup[] | null {
  if (starterRows.length === 0) return null;

  const buckets = new Map<SpieldetailsPositionLine, SfvSpieldetailsPersonRow[]>();
  for (const row of starterRows) {
    const line = mapMatchPositionToLine(row.roleLabel, null);
    const list = buckets.get(line) ?? [];
    list.push(row);
    buckets.set(line, list);
  }

  const groups = LINE_ORDER.filter((line) => (buckets.get(line)?.length ?? 0) > 0).map((line) => ({
    line,
    title: LINE_TITLES[line],
    rows: buckets.get(line) ?? [],
  }));

  const mappable = groups.filter((group) => group.line !== "unknown");
  if (mappable.length === 0) return null;
  return groups;
}

export function pitchViewSupported(groups: SpieldetailsPositionGroup[] | null): boolean {
  if (!groups || groups.length === 0) return false;
  const known = groups.filter((group) => group.line !== "unknown");
  return known.length >= 2 && known.every((group) => group.rows.length > 0);
}

export function extractStartersGroup(groups: SfvSpieldetailsRosterGroup[]): SfvSpieldetailsRosterGroup | null {
  return groups.find((group) => group.bucket === "starters") ?? null;
}