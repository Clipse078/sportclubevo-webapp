import { addMonthsBillingUtc, formatBillingDateOnly } from "@/lib/billing/recurring/billing-period";

export function planSponsorContractReminders(input: {
  endDate: Date;
  monthsBefore: readonly number[];
  firstEligibleDate: string;
}): { monthsBefore: number; dueDate: string }[] {
  const offsets = [...new Set(input.monthsBefore)];
  if (offsets.some((offset) => !Number.isSafeInteger(offset) || offset < 1 || offset > 120)) {
    throw new RangeError("Reminder offsets must be whole months between 1 and 120.");
  }

  return offsets
    .sort((a, b) => b - a)
    .map((monthsBefore) => ({
      monthsBefore,
      dueDate: formatBillingDateOnly(addMonthsBillingUtc(input.endDate, -monthsBefore)),
    }))
    .filter(({ dueDate }) => dueDate >= input.firstEligibleDate);
}
export function sponsorReminderCalendarDate(now: Date): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Zurich",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
