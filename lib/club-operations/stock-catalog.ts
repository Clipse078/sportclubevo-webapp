import { available, reserved } from "./workflows";
import { loans, type Inventory } from "./inventory";
import {assertTracking,type TrackingMode} from "./inventory-tracking";
import { reviewerLabels } from "../reviewer-labels";

export const CATALOG_LIMIT = 1000;
export const CATALOG_TEAM_LIMIT = 500;
const LOT_LIMIT = 20000;
export type CatalogSource = { id: string; body: Pick<Inventory, "title"|"variant"|"category"|"location"|"minimum"|"archived"|"sample"|"stock"|"lots"|"trackingMode"|"serialNumber"> };
export type CatalogFilter = { q: string; category: string; status: "active"|"archive"|"all"; page: number; article: string };
export type CatalogItem = { trackingMode?:TrackingMode;serialNumber?:string;id: string; title: string; category: string; location: string; minimum: number; archived: boolean; sample: boolean; total: number; free: number; issued: number; reserved: number; repair: number };
export type CatalogDistribution = { teams: { id: string; name: string; isActive: boolean; issued: number }[]; unresolved: number };
export type CatalogView = { ok: true; items: CatalogItem[]; categories: string[]; count: number; page: number; pages: number; selected: CatalogItem | null; distribution: CatalogDistribution | null }
  | { ok: false; reason: "limit"|"integrity" };

const PAGE_SIZE = 25;
export function parseCatalogFilter(input: Record<string, string|string[]|undefined>): CatalogFilter {
  const s = (name: string, max: number) => typeof input[name] === "string" ? input[name].trim().slice(0, max) : "";
  const category = s("kategorie", 70);
  const status = s("status", 8);
  const page = s("seite", 8);
  return { q: s("q", 100), category, status: status === "archive" || status === "all" ? status : "active",
    page: /^\d{1,8}$/.test(page) ? Math.max(1, Number(page)) : 1, article: s("artikel", 110) };
}

export function buildCatalog(rows: CatalogSource[], filter: CatalogFilter): CatalogView {
  if (rows.length > CATALOG_LIMIT) return { ok: false, reason: "limit" };
  if (new Set(rows.map(row => row.id)).size !== rows.length) return { ok: false, reason: "integrity" };
  let lotCount = 0;
  try {
    const summaries = rows.map(({ id, body }) => {
      if (typeof body.title !== "string" || !body.title.trim() || typeof body.category !== "string" || typeof body.location !== "string" ||
          (body.variant !== undefined && body.variant !== null && typeof body.variant !== "string") ||
          !Number.isSafeInteger(body.minimum) || body.minimum < 0 || typeof body.archived !== "boolean") throw Error("invalid article");
      const trackingMode=assertTracking(body);
      const free = available(body.stock);
      const current = loans(body);
      lotCount += current.length;
      const held = reserved(body.stock);
      const issued = body.stock.total - body.stock.repair - free - held;
      if (body.archived && (issued || held || body.stock.repair)) throw Error("archived balance");
      return { id, title: [body.title, body.variant].filter(Boolean).join(" "), category: body.category, location: body.location,
        minimum: body.minimum, archived: body.archived, sample: Boolean(body.sample), total: body.stock.total, free, issued, reserved: held, repair: body.stock.repair,...(trackingMode!=="quantity"?{trackingMode}:{}),...(body.serialNumber?{serialNumber:body.serialNumber}:{}) };
    });
    if (lotCount > LOT_LIMIT) return { ok: false, reason: "limit" };
    const col = new Intl.Collator("de-CH");
    const statusRows = summaries.filter(item => filter.status === "all" || item.archived === (filter.status === "archive"));
    const categories = [...new Set(statusRows.map(item => item.category))].filter(Boolean).sort(col.compare);
    const terms = filter.q.toLocaleLowerCase("de-CH").split(/\s+/).filter(Boolean);
    const matches = statusRows.filter(item => (!filter.category || item.category === filter.category) &&
      terms.every(term => [item.title, item.category, item.location, item.serialNumber].join(" ").toLocaleLowerCase("de-CH").includes(term)))
      .sort((a,b) => col.compare(a.title,b.title) || a.id.localeCompare(b.id));
    const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    const page = Math.min(Math.max(1, filter.page), pages);
    const items = matches.slice((page-1)*PAGE_SIZE, page*PAGE_SIZE);
    const selected = items.find(item => item.id === filter.article) ?? items[0] ?? null;
    return { ok: true, items, categories, count: matches.length, page, pages, selected, distribution: null };
  } catch { return { ok: false, reason: "integrity" }; }
}

/** Only exact team holders for the selected article; no person holder identifiers or names. */
export function catalogTeamHoldings(source: CatalogSource) {
  const holdings = new Map<string, number>();
  for (const { holder, quantity } of loans(source.body)) {
    if (!holder.startsWith("team:")) continue;
    const id = holder.slice(5);
    if (!/^[\w-]{1,110}$/.test(id)) throw Error("invalid team holder");
    const count = (holdings.get(id) ?? 0) + quantity;
    if (!Number.isSafeInteger(count)) throw Error("invalid quantity");
    holdings.set(id, count);
  }
  return holdings;
}

export function buildCatalogDistribution(holdings: Map<string, number>, teams: {id:string;name:string;isActive:boolean}[]): CatalogDistribution {
  const labels = new Map(reviewerLabels(teams, "Team").map(team => [team.id, team.name]));
  const matched = teams.filter(team => holdings.has(team.id)).map(team => ({ ...team, name: labels.get(team.id)!, issued: holdings.get(team.id)! }));
  const known = new Set(matched.map(team => team.id));
  const unresolved = [...holdings].reduce((sum,[id,count]) => sum + (known.has(id) ? 0 : count),0);
  return { teams: matched.sort((a,b) => a.name.localeCompare(b.name,"de-CH") || a.id.localeCompare(b.id)), unresolved };
}
