import type { Row } from "@/lib/finance/invoicing/model";

export const ageingBands = ["1–30 Tage", "31–60 Tage", "61–90 Tage", "Über 90 Tage"] as const;

// Both inputs are calendar dates, so DST must not change the age.
export function ageingBand(row: Pick<Row, "status" | "dueOn">, day: string) {
  if (row.status !== "OPEN") return null;
  const days = (Date.parse(day) - Date.parse(row.dueOn)) / 86400000;
  if (!(days > 0)) return null;
  return ageingBands[days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3];
}
