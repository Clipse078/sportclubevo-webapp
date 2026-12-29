import { loans, returnWindow, shiftDay, type Inventory } from "./inventory";
import { available } from "./workflows";
import type { TeamInventoryGroup } from "./team-inventory";

export const STOCK_REPORT_LIMIT = 1000;
const LOT_LIMIT = 20000;
type ReportArticle = Pick<Inventory, "title" | "variant" | "category" | "location" | "archived" | "sample" | "minimum" | "lastCount" | "stock" | "lots">;
export type StockReportSource = { body: ReportArticle };
export type StockReportResult =
  | { ok: true; csv: string; filename: string; count: number }
  | { ok: false; reason: "limit" | "integrity" };

function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function text(value: unknown, max: number, optional = false): string {
  if (optional && value === undefined) return "";
  if (typeof value !== "string" || value.length > max || value.includes("\0")) throw Error("invalid article text");
  return value;
}

// Quoting alone does not prevent spreadsheet formula execution. Protect all
// user-supplied text, including a formula following whitespace or controls.
function cell(value: string | number) {
  if (typeof value === "number") return String(value);
  const cleaned = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
  const safe = /^[\s\uFEFF]*[=+@-]/u.test(cleaned) ? "'" + cleaned : cleaned;
  return '"' + safe.replace(/"/g, '""') + '"';
}

const columns = ["Stichtag", "Artikel", "Variante", "Kategorie", "Standort", "Status", "Testartikel",
  "Gesamt", "Verfügbar", "Ausgeliehen", "Reparatur", "Überfällig", "Nächste 7 Tage", "Ohne Frist",
  "Mindestbestand", "Nachbestellen", "Letzte Inventur"];

/** Complete bounded report of the latest article balances, not a second
 * inventory ledger. Outputs only aggregate article data, never holder IDs,
 * person names, notes, movement history or raw JSON. */
export function buildStockReport(rows: StockReportSource[], today: string): StockReportResult {
  if (rows.length > STOCK_REPORT_LIMIT) return { ok: false, reason: "limit" };
  if (!validDay(today)) return { ok: false, reason: "integrity" };
  const until = shiftDay(today, 6);
  const lines = [columns.map(cell).join(";")];
  let lotCount = 0;
  try {
    for (const { body } of rows) {
      const article = text(body.title, 100);
      if (!article.trim() || typeof body.archived !== "boolean" ||
          (body.sample !== undefined && typeof body.sample !== "boolean") ||
          !Number.isSafeInteger(body.minimum) || body.minimum < 0) throw Error("invalid article");
      const free = available(body.stock);
      const borrowed = body.stock.total - body.stock.repair - free;
      if (body.archived && (borrowed || body.stock.repair)) throw Error("archived with open balances");
      if (body.lots !== undefined && !Array.isArray(body.lots)) throw Error("invalid lots");
      const lots = loans(body);
      lotCount += lots.length;
      if (lotCount > LOT_LIMIT) return { ok: false, reason: "limit" };
      let undated = 0;
      for (const lot of lots) {
        if (!/^(team|person):[\w-]{1,110}$/.test(lot.holder) || (lot.due !== "" && !validDay(lot.due))) throw Error("invalid lot");
        if (!lot.due) undated += lot.quantity;
      }
      const lastCount = body.lastCount === undefined ? "" : body.lastCount;
      if (lastCount !== "" && (!validDay(lastCount) || lastCount > today)) throw Error("invalid count date");
      const { late, soon } = returnWindow(body, today, until);
      lines.push([today, article, text(body.variant, 60, true), text(body.category, 70), text(body.location, 100),
        body.archived ? "Archiviert" : "Aktiv", body.sample ? "Ja" : "Nein",
        body.stock.total, free, borrowed, body.stock.repair, late, soon, undated, body.minimum,
        !body.archived && free <= body.minimum ? "Ja" : "Nein", lastCount].map(cell).join(";"));
    }
  } catch {
    return { ok: false, reason: "integrity" };
  }
  return { ok: true, csv: "\uFEFF" + lines.join("\r\n") + "\r\n", filename: "SCE-Materialbestand-" + today + ".csv", count: rows.length };
}

/** Export the already authorized canonical inverse index for one team. Legacy
 * custody has no season identity, so the report labels it explicitly. */
export function buildTeamStockReport(group: TeamInventoryGroup, today: string): StockReportResult {
  if (!validDay(today)) return { ok: false, reason: "integrity" };
  if (group.items.length > STOCK_REPORT_LIMIT) return { ok: false, reason: "limit" };
  const headers = ["Stichtag", "Team", "Zeitraum", "Artikel", "Kategorie", "Standort", "Testartikel",
    "Ausgeliehen", "Überfällig", "Nächste 7 Tage", "Ohne Frist"];
  const lines = [headers.map(cell).join(";")];
  for (const item of group.items) {
    lines.push([today, group.name, "Saisonübergreifend", item.title, item.category, item.location,
      item.sample ? "Ja" : "Nein", item.quantity, item.late, item.soon, item.undated].map(cell).join(";"));
  }
  return { ok: true, csv: "\uFEFF" + lines.join("\r\n") + "\r\n",
    filename: "SCE-Teambestand-" + today + ".csv", count: group.items.length };
}
