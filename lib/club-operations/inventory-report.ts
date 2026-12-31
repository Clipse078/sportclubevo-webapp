import { available, reserved } from "./workflows";
import type { Stock } from "./workflows";
import { loans, shiftDay } from "./inventory";
import type { Inventory } from "./inventory";

export const STOCK_REPORT_LIMIT = 2500;
const STOCK_REPORT_LOT_LIMIT = 50000;
export const reportStatuses = {
  active: "Aktive Artikel", low: "Mindestbestand erreicht", late: "Überfällige Rückgaben",
  repair: "In Reparatur", uncounted: "Noch nie gezählt", archive: "Archiv",
} as const;
export type ReportStatus = keyof typeof reportStatuses;
export type ReportFilter = { status: ReportStatus; query: string };
export type StockReportSource = { id: string; body: unknown };
export type StockReportRow = {
  id: string; title: string; variant: string; category: string; location: string; sample: boolean;
  archived: boolean; total: number; free: number; issued: number; reserved: number; repair: number; minimum: number;
  late: number; soon: number; undated: number; lastCount: string | null;
};
export type ReportTotals = { articles: number; total: number; free: number; issued: number; reserved: number; repair: number; low: number; late: number; uncounted: number };
export type StockReportResult = { ok: true; day: string; rows: StockReportRow[]; totals: ReportTotals } |
  { ok: false; reason: "limit" | "integrity" };

export function parseReportFilter(status: unknown, query: unknown): ReportFilter {
  return {
    status: typeof status === "string" && Object.hasOwn(reportStatuses, status) ? status as ReportStatus : "active",
    query: typeof query === "string" ? query.trim().slice(0, 100) : "",
  };
}
function text(value: unknown, max: number, optional = false): string {
  if (optional && (value == null || value === "")) return "";
  if (typeof value !== "string" || value.length > max || value.includes("\0")) throw Error("Artikel prüfen");
  return value;
}
function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw Error("Bestand prüfen");
  return value;
}
function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}
function readRow(source: StockReportSource, today: string): StockReportRow {
  if (!source.body || typeof source.body !== "object" || !/^[\w-]{1,110}$/.test(source.id)) throw Error("Artikel prüfen");
  const body = source.body as Record<string, unknown>;
  if (typeof body.archived !== "boolean" || (body.sample != null && typeof body.sample !== "boolean")) throw Error("Status prüfen");
  if (!body.stock || typeof body.stock !== "object") throw Error("Bestand prüfen");
  const stock = body.stock as Stock;
  if (!stock.loans || typeof stock.loans !== "object" || Array.isArray(stock.loans)) throw Error("Bestand prüfen");
  const free = count(available(stock));
  const total = count(stock.total), repair = count(stock.repair), minimum = count(body.minimum);
  const held = count(reserved(stock));
  const issued = count(total - repair - free - held);
  if (body.archived && (issued || held || repair)) throw Error("Archivbestand prüfen");
  if (body.lots != null && !Array.isArray(body.lots)) throw Error("Ausleihe prüfen");
  const entries = loans({ stock, lots: (body.lots ?? undefined) as Inventory["lots"] });
  let late = 0, soon = 0, undated = 0;
  const until = shiftDay(today, 6);
  for (const entry of entries) {
    if (typeof entry.holder !== "string" || !/^(team|person):[\w-]{1,110}$/.test(entry.holder)) throw Error("Ausleihe prüfen");
    if (entry.due === "") undated += entry.quantity;
    else if (!isDay(entry.due)) throw Error("Frist prüfen");
    else if (entry.due < today) late += entry.quantity;
    else if (entry.due <= until) soon += entry.quantity;
  }
  const lastCount = body.lastCount == null || body.lastCount === "" ? null : body.lastCount;
  if (lastCount !== null && (!isDay(lastCount) || lastCount > today)) throw Error("Inventurdatum prüfen");
  const title = text(body.title, 100);
  if (!title.trim()) throw Error("Artikel prüfen");
  return { id: source.id, title, variant: text(body.variant, 60, true), category: text(body.category, 70, true),
    location: text(body.location, 100, true), sample: body.sample === true, archived: body.archived,
    total, free, issued, reserved: held, repair, minimum, late, soon, undated, lastCount };
}
export function buildStockReport(sources: readonly StockReportSource[], today: string, filter: ReportFilter): StockReportResult {
  if (sources.length > STOCK_REPORT_LIMIT) return { ok: false, reason: "limit" };
  let lots = 0;
  for (const source of sources) {
    const body = source.body as { stock?: { loans?: object }; lots?: unknown[] } | null;
    lots += Array.isArray(body?.lots) ? body.lots.length : Object.keys(body?.stock?.loans ?? {}).length;
    if (lots > STOCK_REPORT_LOT_LIMIT) return { ok: false, reason: "limit" };
  }
  try {
    if (!isDay(today) || new Set(sources.map(source => source.id)).size !== sources.length) throw Error("Bestand prüfen");
    const term = filter.query.toLocaleLowerCase("de-CH");
    const rows = sources.map(source => readRow(source, today)).filter(row => {
      if (row.archived !== (filter.status === "archive")) return false;
      if (filter.status === "low" && row.free > row.minimum) return false;
      if (filter.status === "late" && !row.late) return false;
      if (filter.status === "repair" && !row.repair) return false;
      if (filter.status === "uncounted" && row.lastCount) return false;
      return [row.title, row.variant, row.category, row.location].some(value => value.toLocaleLowerCase("de-CH").includes(term));
    }).sort((a,b) => a.title.localeCompare(b.title, "de-CH") || a.variant.localeCompare(b.variant, "de-CH") || a.id.localeCompare(b.id));
    const totals: ReportTotals = { articles: rows.length, total: 0, free: 0, issued: 0, reserved: 0, repair: 0, low: 0, late: 0, uncounted: 0 };
    for (const row of rows) {
      for (const key of ["total", "free", "issued", "reserved", "repair", "late"] as const) totals[key] = count(totals[key] + row[key]);
      if (row.free <= row.minimum) totals.low++;
      if (!row.lastCount) totals.uncounted++;
    }
    return { ok: true, day: today, rows, totals };
  } catch { return { ok: false, reason: "integrity" }; }
}
/** Excel-compatible UTF-8 CSV; never allow article labels to become spreadsheet formulas. */
function csvCell(value: string | number) {
  if (typeof value === "number") return String(value);
  const cleaned = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
  const safe = /^[\s\uFEFF]*[=+\-@]/u.test(cleaned) ? "'" + cleaned : cleaned;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function exportStockCsv(report: Extract<StockReportResult, { ok: true }>) {
  const headers = ["Stichtag","Artikel","Variante","Kategorie","Standort","Testartikel","Status","Gesamt","Verfügbar",
    "Ausgegeben","Reserviert","Reparatur","Mindestbestand","Überfällig","Nächste 7 Tage","Ohne Frist","Letzte Inventur"];
  const records = report.rows.map(row => [report.day,row.title,row.variant,row.category,row.location,row.sample?"Ja":"Nein",row.archived?"Archiv":"Aktiv",
    row.total,row.free,row.issued,row.reserved,row.repair,row.minimum,row.late,row.soon,row.undated,row.lastCount??""]);
  return "\uFEFF" + [headers, ...records].map(row => row.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
