import { describe, expect, it } from "vitest";
import { buildStockReport, STOCK_REPORT_LIMIT, type StockReportSource } from "./stock-report";

const today = "2026-12-29";
const article = (patch: Partial<StockReportSource["body"]> = {}): StockReportSource => ({
  body: {
    title: "Ball", variant: "Gr. 4", category: "Training", location: "Lager", archived: false,
    sample: false, minimum: 5, lastCount: today,
    stock: { total: 10, repair: 1, loans: { "team:test": 3, "person:private": 2 } },
    lots: [{ holder: "team:test", quantity: 2, due: "2026-12-28" },
      { holder: "team:test", quantity: 1, due: "2027-01-04" },
      { holder: "person:private", quantity: 2, due: "" }], ...patch
  }
});
function csv(rows: StockReportSource[]) {
  const result = buildStockReport(rows, today);
  expect(result.ok).toBe(true);
  if (!result.ok) throw Error("report failed");
  return result;
}

describe("stock report", () => {
  it("reconciles physical balance, repair, overdue, upcoming and undated as of the club day", () => {
    const result = csv([article()]);
    expect(result.filename).toBe("SCE-Materialbestand-2026-12-29.csv");
    expect(result.count).toBe(1);
    expect(result.csv).toContain('"2026-12-29";"Ball";"Gr. 4";"Training";"Lager";"Aktiv";"Nein";10;4;5;1;2;1;2;5;"Ja";"2026-12-29"');
    expect(result.csv).not.toMatch(/team:test|person:private/);
  });
  it("distinguishes archived, synthetic and legacy undated balances; empty exports retain headers", () => {
    const archived = article({ archived: true, sample: true, stock: { total: 2, repair: 0, loans: {} }, lots: [], lastCount: undefined });
    expect(csv([archived]).csv).toContain('"Archiviert";"Ja";2;2;0;0;0;0;0;5;"Nein";""');
    expect(csv([article({ lots: undefined })]).csv).toContain(';10;4;5;1;0;0;5;5;"Ja";');
    expect(csv([])).toMatchObject({ count: 0, csv: expect.stringContaining("Stichtag") });
  });
  it("quotes delimiters and embedded quotes and neutralizes spreadsheet formulas and leading whitespace/control marks", () => {
    const result = csv([article({ title: '=HYPERLINK("x";"y")', variant: "\t+cmd", category: " \uFEFF@SUM(A1)", location: "-1+1" })]);
    expect(result.csv).toContain('"\'=HYPERLINK(""x"";""y"")"');
    expect(result.csv).toContain('"\' +cmd"');
    expect(result.csv).toContain('"\' \uFEFF@SUM(A1)"');
    expect(result.csv).toContain('"\'-1+1"');
  });
  it("fails closed rather than omitting corrupt rows, dates, lots or oversize reports", () => {
    for (const bad of [
      article({ minimum: -1 }), article({ archived: true }),
      article({ stock: { total: 1, repair: 2, loans: {} } }),
      article({ lots: null as unknown as [] }),
      article({ lots: [{ holder: "team:test", quantity: 3, due: "2026-02-30" }] }),
      article({ lastCount: "2026-12-30" }),
    ]) expect(buildStockReport([article(), bad], today)).toEqual({ ok: false, reason: "integrity" });
    expect(buildStockReport(Array.from({ length: STOCK_REPORT_LIMIT + 1 }, () => article()), today)).toEqual({ ok: false, reason: "limit" });
    expect(buildStockReport([article()], "2026-02-30")).toEqual({ ok: false, reason: "integrity" });
  });
  it("does not expose surplus private properties in a legacy row", () => {
    const row = article();
    Object.assign(row.body, { note: "SECRET NOTE", responsible: "person:private", movementNote: "SECRET MOVEMENT", detail: "SECRET HOLDER" });
    expect(csv([row]).csv).not.toMatch(/SECRET|person:private/);
  });
});
