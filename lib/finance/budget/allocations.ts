import * as z from "zod/mini";

const amount = z.int().check(z.minimum(0), z.maximum(999999999999));
const label = z.string().check(z.trim(), z.minLength(1), z.maxLength(90));
export const distribution = z
  .array(
    z.object({
      name: label,
      amountMinor: amount,
      teams: z
        .array(
          z.object({
            id: z.string().check(z.minLength(1), z.maxLength(128)),
            name: z.string().check(z.minLength(1), z.maxLength(512)),
            amountMinor: amount,
          }),
        )
        .check(z.maxLength(200)),
    }),
  )
  .check(z.maxLength(100));
export type Distribution = z.infer<typeof distribution>;
export type Choice = { id: string; name: string };
export type AllocationState = {
  rows: Distribution;
  revision: number;
  teams: Choice[];
  /** Same-tenant inactive teams referenced by this saved plan, or null above review limits. */
  inactiveTeams: Choice[] | null;
  departments: string[];
  editable: boolean;
};

export function allocationProblem(rows: Distribution, expenses: number) {
  const names = new Set<string>();
  const teams = new Set<string>();
  let remaining = expenses;
  for (const row of rows) {
    const key = row.name.trim().normalize("NFC").toLocaleLowerCase("de-CH");
    if (!key) return "Abteilung benennen.";
    if (names.has(key)) return "Abteilungen bitte eindeutig benennen.";
    names.add(key);
    let available = row.amountMinor;
    for (const team of row.teams) {
      if (!team.id) return "Team auswählen.";
      if (teams.has(team.id)) return "Jedes Team nur einmal zuweisen.";
      teams.add(team.id);
      available -= team.amountMinor;
    }
    if (available < 0)
      return "Teamanteile übersteigen den Betrag für " + row.name + ".";
    remaining -= row.amountMinor;
  }
  return remaining < 0 && rows.length ? "Über Budget" : null;
}
