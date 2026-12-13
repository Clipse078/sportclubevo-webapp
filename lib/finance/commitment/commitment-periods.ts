export type CommitmentPeriod = { currency:string; month:string|null; amountMinor:number; count:number };

// The DB already scopes these aggregates by tenant, selected year and ACTIVE status.
export function commitmentPeriods(rows: {
  currency:string;
  expectedPaymentDate:Date|null;
  _count:{_all:number};
  _sum:{amountMinor:number|null};
}[]) {
  const periods = new Map<string,CommitmentPeriod>();
  for(const row of rows){
    const month = row.expectedPaymentDate?.toISOString().slice(0,7) ?? null;
    const key = row.currency + "/" + (month ?? "~");
    const period = periods.get(key) ?? {currency:row.currency, month, amountMinor:0,count:0};
    period.amountMinor+=row._sum.amountMinor ?? 0;
    period.count+=row._count._all;
    periods.set(key,period);
  }
  return [...periods.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,p])=>p);
}
