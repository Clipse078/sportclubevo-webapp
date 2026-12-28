import { z } from "zod";
import { period, type Tariff } from "./pricing";

export const maxMembershipTariffMappings = 20;
export const maxMembershipTariffRows = 10_000;
export const maxMembershipFamilyLinks = 20_000;

export const membershipTariffPreviewInput = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  day: z.iso.date(),
  includeFamily: z.boolean().default(false),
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
  canReviewFamily: boolean;
  categories: { id: string; name: string }[];
  tariffs: { id?: string; name: string; kind: NonNullable<Tariff["kind"]>; cycle: NonNullable<Tariff["cycle"]> }[];
};

export type MembershipFamilyReview =
  | { status: "limit" }
  | {
      status: "complete";
      linkedPeople: number;
      multipleContacts: number;
      sharedContacts: number;
    };

/**
 * Count recorded relationships, not households, legal responsibility or payers.
 * Only a uniquely linked child contributes to a shared-contact candidate;
 * the contact is included as a participant only if already in the selection.
 * Never merge relationship chains into a household.
 */
export function calculateMembershipFamilyReview(
  selectedPeople: ReadonlySet<string>,
  links: readonly { childPersonId: string; guardianPersonId: string }[],
): MembershipFamilyReview {
  const contacts = new Map<string, Set<string>>();
  for (const { childPersonId, guardianPersonId } of links) {
    if (!selectedPeople.has(childPersonId) || childPersonId === guardianPersonId) continue;
    const ids = contacts.get(childPersonId) ?? new Set<string>();
    ids.add(guardianPersonId);
    contacts.set(childPersonId, ids);
  }
  let multipleContacts = 0;
  const uniqueChildren = new Map<string, Set<string>>();
  for (const [childId, ids] of contacts) {
    if (ids.size !== 1) {
      multipleContacts += 1;
      continue;
    }
    const contact = ids.values().next().value!;
    const participants = uniqueChildren.get(contact) ?? new Set<string>();
    participants.add(childId);
    if (selectedPeople.has(contact)) participants.add(contact);
    uniqueChildren.set(contact, participants);
  }
  return {
    status: "complete",
    linkedPeople: contacts.size,
    multipleContacts,
    sharedContacts: [...uniqueChildren.values()].filter(participants => participants.size >= 2).length,
  };
}

export type MembershipTariffResult = {
  people: number;
  conflicts: number;
  multiMembershipPeople: number;
  duplicateMatchPeople: number;
  familyReview?: MembershipFamilyReview;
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

  const byPerson = new Map<string, { categories: Set<string>; names: Set<string>; duplicateMatch: boolean }>();
  for (const { personId, categoryId } of memberships) {
    const matching = categoryId && byCategory.get(categoryId);
    if (!categoryId || !matching) continue;
    const person = byPerson.get(personId) ?? { categories: new Set<string>(), names: new Set<string>(), duplicateMatch: false };
    if (person.categories.has(categoryId)) continue;
    person.categories.add(categoryId);
    for (const name of matching) {
      if (person.names.has(name)) person.duplicateMatch = true;
      person.names.add(name);
    }
    byPerson.set(personId, person);
  }

  const rows = new Map(options.tariffs.filter(({ name }) => selectedTariffs.has(name)).map((tariff) => [
    tariff.name,
    { ...tariff, period: period(tariff.cycle, options.year, day), matches: 0, conflicts: 0 },
  ]));
  let conflicts = 0;
  let multiMembershipPeople = 0;
  let duplicateMatchPeople = 0;

  for (const { categories, names, duplicateMatch } of byPerson.values()) {
    if (categories.size > 1) multiMembershipPeople += 1;
    if (duplicateMatch) duplicateMatchPeople += 1;
    const matched = Array.from(names, (name) => rows.get(name)).filter(row => row !== undefined);
    const conflicting = matched.filter(({ kind }) => kind !== "Zusatz");
    if (conflicting.length > 1) {
      conflicts += 1;
      for (const row of conflicting) row.conflicts += 1;
    }
    for (const row of matched) row.matches += 1;
  }

  return { people: byPerson.size, conflicts, multiMembershipPeople, duplicateMatchPeople, rows: Array.from(rows.values()) };
}
