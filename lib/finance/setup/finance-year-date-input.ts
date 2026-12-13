/** Format a FinanceYear boundary for `<input type="date">` (UTC calendar day). */
export function formatFinanceYearDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Propose a continuous twelve-month season without changing existing periods.
export function nextFinanceYearDates(years: { endDate:string }[], today = new Date()) {
  const last = years.map(y=>y.endDate).sort().at(-1);
  const start = last ? new Date(last+"T00:00:00Z") : new Date(Date.UTC(today.getUTCFullYear(),0,1));
  if (last) start.setUTCDate(start.getUTCDate()+1);
  const end = new Date(start);
  end.setUTCFullYear(start.getUTCFullYear()+1);
  end.setUTCDate(end.getUTCDate()-1);
  return {startDate:formatFinanceYearDateInputValue(start),endDate:formatFinanceYearDateInputValue(end)};
}
