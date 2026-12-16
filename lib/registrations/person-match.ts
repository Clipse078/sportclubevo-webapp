/**
 * lib/registrations/person-match.ts
 *
 * REGISTRATION-01F — Goal 2: automatic person lookup.
 *
 * When a registration is opened, existing Person records are searched by
 * email / phone / first+last name so the coordinator can see at a glance
 * whether this applicant already exists — and never create a duplicate
 * Person silently (Goal 11).
 *
 * Matching is intentionally conservative:
 *   - exact email match  → CONFIRMED (very unlikely to be a coincidence)
 *   - phone or full-name match → POSSIBLE (needs a human to confirm)
 *   - nothing found       → NONE
 *   - registration.personId already set → LINKED (no search needed)
 *
 * Restrict identity matches to the resolved club before applying candidate limits.
 */

import { prisma } from "@/lib/db/prisma";

export type PersonMatchReason = "EMAIL" | "PHONE" | "NAME";

export type PersonMatchStatus = "NONE" | "POSSIBLE" | "CONFIRMED" | "LINKED";

export type PersonMatchCandidate = {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  reasons: PersonMatchReason[];
};

export type PersonMatchResult = {
  status: PersonMatchStatus;
  /** Best-first. Empty when status is "NONE" or "LINKED". */
  candidates: PersonMatchCandidate[];
};

type MatchInput = {
  email: string;
  phone: string | null;
  firstName: string;
  lastName: string;
};

/** Strips everything but digits and a leading "+" so "+41 79 123 45 67" ≈ "0791234567". */
export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/[^\d+]/g, "");
  // Normalize Swiss "0..." vs "+41..." vs "0041..." to the same tail so a
  // parent's phone submitted differently still matches an existing record.
  const tail = digits.replace(/^(\+41|0041|0)/, "");
  return tail || null;
}

const PERSON_MATCH_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  displayName: true,
  email: true,
  phone: true,
  dateOfBirth: true,
} as const;

type PersonMatchRow = {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  email: string | null;
  phone: string | null;
  dateOfBirth: Date | null;
};

function scoreCandidate(person: PersonMatchRow, input: MatchInput): PersonMatchReason[] {
  const reasons: PersonMatchReason[] = [];

  if (person.email && person.email.trim().toLowerCase() === input.email.trim().toLowerCase()) {
    reasons.push("EMAIL");
  }

  const normalizedInputPhone = normalizePhone(input.phone);
  const normalizedPersonPhone = normalizePhone(person.phone);
  if (normalizedInputPhone && normalizedPersonPhone && normalizedInputPhone === normalizedPersonPhone) {
    reasons.push("PHONE");
  }

  if (
    person.firstName.trim().toLowerCase() === input.firstName.trim().toLowerCase() &&
    person.lastName.trim().toLowerCase() === input.lastName.trim().toLowerCase()
  ) {
    reasons.push("NAME");
  }

  return reasons;
}

function toCandidate(person: PersonMatchRow, reasons: PersonMatchReason[]): PersonMatchCandidate {
  return {
    id: person.id,
    firstName: person.firstName,
    lastName: person.lastName,
    displayName: person.displayName,
    email: person.email,
    phone: person.phone,
    dateOfBirth: person.dateOfBirth ? person.dateOfBirth.toISOString() : null,
    reasons,
  };
}

function resultFromCandidates(candidates: PersonMatchCandidate[]): PersonMatchResult {
  if (candidates.length === 0) {
    return { status: "NONE", candidates: [] };
  }
  const status: PersonMatchStatus = candidates.some((c) => c.reasons.includes("EMAIL"))
    ? "CONFIRMED"
    : "POSSIBLE";
  // Best matches first: EMAIL > PHONE > NAME, more reasons first.
  const rank = (c: PersonMatchCandidate) =>
    (c.reasons.includes("EMAIL") ? 100 : 0) +
    (c.reasons.includes("PHONE") ? 10 : 0) +
    (c.reasons.includes("NAME") ? 1 : 0);
  const sorted = [...candidates].sort((a, b) => rank(b) - rank(a));
  return { status, candidates: sorted.slice(0, 5) };
}

/**
 * Finds existing Person candidates for a single registration's identity
 * fields. Used both by the detail view (Goal 2) and by the "Create Person"
 * safety check (Goal 11).
 */
export async function findPersonMatches(tenantId: string, input: MatchInput): Promise<PersonMatchResult> {
  if (!tenantId) throw new Error("A tenant is required for registration matching");
  const normalizedPhone = normalizePhone(input.phone);

  const orConditions: Array<Record<string, unknown>> = [
    { email: { equals: input.email, mode: "insensitive" } },
    {
      AND: [
        { firstName: { equals: input.firstName, mode: "insensitive" } },
        { lastName: { equals: input.lastName, mode: "insensitive" } },
      ],
    },
  ];

  if (normalizedPhone) {
    // Phone is stored inconsistently formatted; fetch a broader candidate
    // set by suffix and re-check equality after normalization in memory.
    orConditions.push({ phone: { contains: normalizedPhone.slice(-9) } });
  }

  const persons = await prisma.person.findMany({
    where: { tenantId, OR: orConditions },
    select: PERSON_MATCH_SELECT,
    take: 25,
  });

  const candidates: PersonMatchCandidate[] = [];
  for (const person of persons) {
    const reasons = scoreCandidate(person, input);
    if (reasons.length > 0) {
      candidates.push(toCandidate(person, reasons));
    }
  }

  return resultFromCandidates(candidates);
}

function identityKeys(input: Pick<PersonMatchRow, "firstName" | "lastName" | "email" | "phone">) {
  const keys = [JSON.stringify([input.firstName.trim().toLowerCase(), input.lastName.trim().toLowerCase()])];
  if (input.email) keys.push("email:" + input.email.trim().toLowerCase());
  const phone = normalizePhone(input.phone);
  if (phone) keys.push("phone:" + phone);
  return keys;
}

/**
 * Match each candidate only with registrations sharing a normalized identity.
 * The tenant predicate applies to every page, including clubs with >500 matches.
 */
export async function attachPersonMatchSummaries<T extends MatchInput & { personId: string | null }>(
  tenantId: string, registrations: T[],
): Promise<(T & { personMatch: PersonMatchResult })[]> {
  if (!tenantId) throw new Error("A tenant is required for registration matching");
  const lookups = new Map<string, number[]>();
  const emails = new Set<string>();
  const names = new Map<string, Set<string>>();
  const suffixes = new Set<string>();
  const matches = registrations.map((): PersonMatchCandidate[] => []);

  registrations.forEach((row, index) => {
    if (row.personId) return;
    for (const key of identityKeys(row)) {
      const indices = lookups.get(key);
      if (indices) indices.push(index);
      else lookups.set(key, [index]);
    }
    const email = row.email.trim().toLowerCase();
    if (email) emails.add(email);
    const phone = normalizePhone(row.phone);
    if (phone) suffixes.add(phone.slice(-9));
    const first = row.firstName.trim().toLowerCase();
    const last = row.lastName.trim().toLowerCase();
    const surnames = names.get(first);
    if (surnames) surnames.add(last);
    else names.set(first, new Set([last]));
  });

  const conditions: Array<Record<string, unknown>> = [];
  if (emails.size) conditions.push({ email: { in: [...emails], mode: "insensitive" } });
  for (const [first, last] of names) {
    conditions.push({
      firstName: { equals: first, mode: "insensitive" },
      lastName: { in: [...last], mode: "insensitive" },
    });
  }
  for (const suffix of suffixes) conditions.push({ phone: { contains: suffix } });

  const pageSize = 500;
  let after: string | undefined;
  while (conditions.length > 0) {
    const people: PersonMatchRow[] = await prisma.person.findMany({
      where: { tenantId, OR: conditions, ...(after ? { id: { gt: after } } : {}) },
      select: PERSON_MATCH_SELECT,
      orderBy: { id: "asc" },
      take: pageSize,
    });
    for (const person of people) {
      const indices = new Set(identityKeys(person).flatMap(key => lookups.get(key) ?? []));
      for (const index of indices) {
        const reasons = scoreCandidate(person, registrations[index]);
        if (reasons.length) matches[index].push(toCandidate(person, reasons));
      }
    }
    if (people.length < pageSize) break;
    after = people[people.length - 1].id;
    // Only the best five can affect the final result, even on later pages.
    matches.forEach((candidates, index) => {
      if (candidates.length > 5) matches[index] = resultFromCandidates(candidates).candidates;
    });
  }

  return registrations.map((row, index) => ({
    ...row,
    personMatch: row.personId
      ? { status: "LINKED" as const, candidates: [] }
      : resultFromCandidates(matches[index]),
  }));
}
