import {
  computeCanonicalFinancialResult,
  type CanonicalFinancialResult,
} from "./canonical-financial-result";
import { formatFinanceCalendarDateIso } from "../dates/finance-calendar-date";

type Year = { id: string; startDate: Date; endDate: Date };
type Entry = {
  effectiveDate: Date;
  financialAccountId: string;
  amountMinor: number;
};
type Account = {
  id: string;
  name: string;
  reportingGroupId: string;
  canonicalSemantic: string;
};

export function priorDate(date: Date) {
  const y = date.getUTCFullYear() - 1,
    m = date.getUTCMonth();
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(date.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate()),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}
export function comparableYear(current: Year, years: Year[]) {
  const matches = years.filter(
    (y) =>
      y.id !== current.id &&
      y.startDate.getTime() === priorDate(current.startDate).getTime() &&
      y.endDate.getTime() === priorDate(current.endDate).getTime(),
  );
  return matches.length === 1 ? matches[0] : null;
}

export function buildTrends(input: {
  year: Year;
  cutoff: Date | null;
  accounts: Account[];
  groups: { id: string; name: string }[];
  entries: Entry[];
  previous: Entry[];
  budget: ReadonlyMap<string, number> | null;
}) {
  const { year, cutoff, entries, previous, budget } = input;
  const end = cutoff && cutoff < year.endDate ? cutoff : year.endDate;
  const accounts = new Map(
    input.accounts
      .filter((a) => ["INCOME", "EXPENSE"].includes(a.canonicalSemantic))
      .map((a) => [a.id, a]),
  );
  const groups = new Map(input.groups.map((g) => [g.id, g.name]));
  const monthly = new Map<string, Record<string, number>>();
  const totals = new Map<string, number>();
  function months(rows: Entry[], start: Date, through: Date, track: boolean) {
    const byMonth = new Map<
      string,
      { canonicalSemantic: string; amountMinor: number }[]
    >();
    for (const row of rows) {
      const account = accounts.get(row.financialAccountId);
      if (!account || row.effectiveDate < start || row.effectiveDate > through)
        continue;
      const key = formatFinanceCalendarDateIso(row.effectiveDate).slice(0, 7);
      const lines = byMonth.get(key) ?? [];
      lines.push({
        canonicalSemantic: account.canonicalSemantic,
        amountMinor: row.amountMinor,
      });
      byMonth.set(key, lines);
      if (track) {
        totals.set(account.id, (totals.get(account.id) ?? 0) + row.amountMinor);
        const values = monthly.get(account.id) ?? {};
        values[key] = (values[key] ?? 0) + row.amountMinor;
        monthly.set(account.id, values);
      }
    }
    return new Map(
      [...byMonth].map(([key, lines]) => [
        key,
        computeCanonicalFinancialResult(lines),
      ]),
    );
  }
  const now = months(entries, year.startDate, end, true);
  const last = months(
    previous,
    priorDate(year.startDate),
    priorDate(end),
    false,
  );
  const series: {
    key: string;
    current: CanonicalFinancialResult | null;
    previous: CanonicalFinancialResult | null;
  }[] = [];
  if (now.size || last.size) {
    for (
      let d = new Date(
        Date.UTC(
          year.startDate.getUTCFullYear(),
          year.startDate.getUTCMonth(),
          1,
        ),
      );
      d <= end;
      d.setUTCMonth(d.getUTCMonth() + 1)
    ) {
      const key = formatFinanceCalendarDateIso(d).slice(0, 7);
      series.push({
        key,
        current: now.get(key) ?? null,
        previous:
          last.get(formatFinanceCalendarDateIso(priorDate(d)).slice(0, 7)) ??
          null,
      });
    }
  }
  const rows = [...accounts.values()]
    .filter((a) => totals.has(a.id) || budget?.get(a.id))
    .map((a) => ({
      id: a.id,
      name: a.name,
      groupId: a.reportingGroupId,
      group: groups.get(a.reportingGroupId) ?? a.name,
      income: a.canonicalSemantic === "INCOME",
      monthly: monthly.get(a.id) ?? {},
      actual: totals.get(a.id) ?? 0,
      budget: budget ? (budget.get(a.id) ?? 0) : null,
    }));
  return { series, rows } as {series:typeof series; rows:typeof rows; throughDay?:string};
}
export type Trends = ReturnType<typeof buildTrends>;

/** Restrict actuals to booked months. Never prorate the annual budget. */
export function trendWindow(data: Trends, start: string, end: string): Trends {
  const series = data.series.filter(x => x.key >= start && x.key <= end);
  if (series.length === data.series.length) return data;
  const rows: Trends["rows"] = [];
  for (const row of data.rows) {
    let actual = 0;
    let booked = false;
    for (const { key } of series) {
      const amount = row.monthly[key];
      if (amount == null) continue;
      booked = true;
      actual += amount;
    }
    if (booked) rows.push({ ...row, actual, budget: null });
  }
  return { series, rows };
}
