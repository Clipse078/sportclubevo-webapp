/**
 * PERSON-UX-04: Pure date-validation helpers for PersonMembership.
 *
 * This module has NO Prisma / DB imports so it is safe to import in
 * unit and UI tests that run without a DATABASE_URL.
 *
 * membership-service.ts imports and re-uses these helpers.
 */

import { zonedDateKey } from "@/lib/weekplanner/date";

/** Validation result type. */
export type MembershipValidationResult =
  | { ok: true }
  | { ok: false; message: string; status: 400 };

/**
 * Validates that endsAt is not earlier than startsAt.
 * Also handles partial updates where only one date is changing.
 */
export function validateDates(
  startsAt: Date | undefined,
  endsAt: Date | null | undefined,
  existingStartsAt?: Date,
): MembershipValidationResult {
  if (endsAt == null) return { ok: true };
  const effectiveStartsAt = startsAt ?? existingStartsAt;
  if (!effectiveStartsAt) return { ok: true };
  if (endsAt < effectiveStartsAt) {
    return {
      ok: false,
      message: "Austrittsdatum darf nicht vor dem Eintrittsdatum liegen.",
      status: 400,
    };
  }
  return { ok: true };
}

export function membershipDayForTenant(now: Date, timeZone?: string | null): string {
  try {
    return zonedDateKey(now, timeZone?.trim() || "UTC");
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return now.toISOString().slice(0, 10);
  }
}

/** Match persisted calendar days, including a membership's entire exit date. */
export function activeMembershipOnDay(day: string) {
  const start = new Date(day + "T00:00:00.000Z");
  const next = new Date(start);
  next.setUTCDate(next.getUTCDate() + 1);
  return {
    status: "ACTIVE" as const,
    startsAt: { lt: next },
    OR: [{ endsAt: null }, { endsAt: { gte: start } }],
  };
}

export type MembershipPeriod = "current" | "upcoming" | "expired" | "ended";

export function membershipDateKey(value: Date | string): string {
  return (typeof value === "string" ? value : value.toISOString()).slice(0, 10);
}

/** Evaluate persisted calendar dates against the club's local day. */
export function membershipPeriodOnDay(
  membership: { status: string; startsAt: Date | string; endsAt?: Date | string | null },
  day: string,
): MembershipPeriod {
  if (membership.status === "ENDED") return "ended";
  if (membershipDateKey(membership.startsAt) > day) return "upcoming";
  if (membership.endsAt && membershipDateKey(membership.endsAt) < day) return "expired";
  return "current";
}


/** Strict calendar day for effective-dated membership input (no rollover of invalid dates). */
export function parseMembershipDay(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0,10) === value ? value : null;
}

/** Same inclusive day boundaries as the server's canonical category-period guard. */
export function membershipCategoryPeriodConflict(
  records: readonly { id:string; category?: {id:string} | null; startsAt:Date|string; endsAt?:Date|string|null }[],
  categoryId: string, startsAt: string, endsAt: string, excludedId?: string,
) {
  if (!categoryId || !parseMembershipDay(startsAt) || (endsAt && !parseMembershipDay(endsAt))) return false;
  return records.some(record => record.id !== excludedId && record.category?.id === categoryId &&
    (!endsAt || membershipDateKey(record.startsAt) <= endsAt) &&
    (!record.endsAt || membershipDateKey(record.endsAt) >= startsAt));
}

export function nextMembershipDay(value:Date|string):string {
  const day=new Date(membershipDateKey(value)+"T00:00:00.000Z");
  day.setUTCDate(day.getUTCDate()+1);
  return day.toISOString().slice(0,10);
}
