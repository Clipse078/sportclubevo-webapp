import { z } from "zod";
import { period, type Tariff } from "./pricing";

export const maxMembershipTariffMappings = 20;
export const maxMembershipTariffRows = 10_000;

export const membershipTariffPreviewInput = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  day: z.iso.date(),
  mappings: z.array(z.strictObject({
    categoryId: z.string().min(1).max(128),
    tariffName: z.string().min(1).max(44),
  })).min(1).max(maxMembershipTariffMappings),
});

export type MembershipTariffMapping = z.infer<typeof membershipTariffPreviewInput>["mappings"][number];

export type MembershipTariffOptions = {
  revision: string;
  year: string;
  firstDay: string;
  lastDay: string;
  defaultDay: string;
  maxMappings: number;
  categories: { id: string; name: string }[];
  tariffs: { id?: string; name: string; kind: NonNullable<Tariff["kind"]>; cycle: NonNullable<Tariff["cycle"]> }[];
};

export type MembershipTariffResult = {
  people: number;
  conflicts: number;
  rows: (MembershipTariffOptions["tariffs"][number] & {
    period: string;
    matches: number;
    conflicts: number;
  })[];
};

export function calculateMembershipTariffPreview(
  memberships: readonly { personId: string; categoryId: string | null }[],
  mappings: readonly MembershipTariffMapping[],
  options: Pick<MembershipTariffOptions, "tariffs" | "year">,
  day: string,
): MembershipTariffResult {
  const byCategory = new Map<string, Set<string>>();
  const selectedTariffs = new Set<string>();
  for (const { categoryId, tariffName } of mappings) {
    const names = byCategory.get(categoryId) ?? new Set<string>();
    names.add(tariffName);
    byCategory.set(categoryId, names);
    selectedTariffs.add(tariffName);
  }

  const byPerson = new Map<string, Set<string>>();
  for (const { personId, categoryId } of memberships) {
    const matching = categoryId && byCategory.get(categoryId);
    if (!matching) continue;
    const names = byPerson.get(personId) ?? new Set<string>();
    for (const name of matching) names.add(name);
    byPerson.set(personId, names);
  }

  const rows = new Map(options.tariffs.filter(({ name }) => selectedTariffs.has(name)).map((tariff) => [
    tariff.name,
    { ...tariff, period: period(tariff.cycle, options.year, day), matches: 0, conflicts: 0 },
  ]));
  let conflicts = 0;

  for (const names of byPerson.values()) {
    const matched = Array.from(names, (name) => rows.get(name)).filter(row => row !== undefined);
    const conflicting = matched.filter(({ kind }) => kind !== "Zusatz");
    if (conflicting.length > 1) {
      conflicts += 1;
      for (const row of conflicting) row.conflicts += 1;
    }
    for (const row of matched) row.matches += 1;
  }

  return { people: byPerson.size, conflicts, rows: Array.from(rows.values()) };
}
