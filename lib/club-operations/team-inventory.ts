import { loans, shiftDay, type Inventory,type InventoryLot } from "./inventory";
import type {CustodyChoice} from "./inventory-batch";
import { available } from "./workflows";
import { reviewerLabels } from "../reviewer-labels";

export const TEAM_INVENTORY_ARTICLE_LIMIT = 1000;
export const TEAM_INVENTORY_TEAM_LIMIT = 500;
export const TEAM_INVENTORY_LOT_LIMIT = 20000;
export type TeamInventoryArticle = Pick<Inventory, "title" | "variant" | "category" | "location" | "archived" | "sample" | "stock" | "lots">;
export type TeamInventorySource = { id: string; body: TeamInventoryArticle };
export type TeamInventoryTeam = { id: string; name: string; isActive: boolean };
export type TeamInventoryItem = {
  id: string; title: string; category: string; location: string; sample: boolean;
  quantity: number; late: number; soon: number; undated: number; dates: [string, number][]; custody?:CustodyChoice[];legacyQuantity?:number;
};
export type TeamInventoryGroup = TeamInventoryTeam & {
  quantity: number; late: number; soon: number; undated: number; items: TeamInventoryItem[];
};
export type TeamInventoryResult = {
  ok: true; groups: TeamInventoryGroup[]; unresolvedQuantity: number;
} | { ok: false; reason: "limit" | "integrity" };

function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}

/**
 * Read-only inverse index of the existing latest stock record. Never mint
 * another loan, infer a season, or include a person ID or unknown team ID.
 */
export function buildTeamInventory(teams: TeamInventoryTeam[], articles: TeamInventorySource[], today: string,resolveCustody?:(lot:InventoryLot)=>CustodyChoice|null): TeamInventoryResult {
  if (teams.length > TEAM_INVENTORY_TEAM_LIMIT || articles.length > TEAM_INVENTORY_ARTICLE_LIMIT) return { ok: false, reason: "limit" };
  if (!validDay(today) || new Set(teams.map(t => t.id)).size !== teams.length ||
      new Set(articles.map(a => a.id)).size !== articles.length) return { ok: false, reason: "integrity" };
  const until = shiftDay(today, 6);
  const labels = new Map(reviewerLabels(teams, "Team").map(t => [t.id, t.name]));
  const groups = new Map(teams.map(t => [t.id, {
    ...t, name: labels.get(t.id)!, quantity: 0, late: 0, soon: 0, undated: 0, items: [] as TeamInventoryItem[],
  }]));
  let unresolvedQuantity = 0;
  let lotCount = 0;
  const verifiedDates = new Set<string>();
  const collator = new Intl.Collator("de-CH");
  try {
    for (const { id, body } of articles) {
      available(body.stock);
      const current = loans(body);
      lotCount += current.length;
      if (lotCount > TEAM_INVENTORY_LOT_LIMIT) return { ok: false, reason: "limit" };
      const perTeam = new Map<string, Map<string, number>>();
      const allocations=new Map<string,CustodyChoice[]>();
      for (const lot of current) {
        if (!lot.holder.startsWith("team:")) continue;
        if (body.archived) throw Error("Bestand prüfen");
        if (lot.due !== "" && !verifiedDates.has(lot.due)) {
          if (!validDay(lot.due)) throw Error("Bestand prüfen");
          verifiedDates.add(lot.due);
        }
        const teamId = lot.holder.slice(5);
        if (!groups.has(teamId)) {
          unresolvedQuantity += lot.quantity;
          if (!Number.isSafeInteger(unresolvedQuantity)) throw Error("Bestand prüfen");
          continue;
        }
        const dates = perTeam.get(teamId) ?? new Map<string, number>();
        dates.set(lot.due, (dates.get(lot.due) ?? 0) + lot.quantity);
        perTeam.set(teamId, dates);
        const allocation=resolveCustody?.(lot);if(allocation){const list=allocations.get(teamId)??[];list.push(allocation);allocations.set(teamId,list);}
      }
      for (const [teamId, dates] of perTeam) {
        const group = groups.get(teamId)!;
        const item: TeamInventoryItem = {
          id, title: [body.title, body.variant].filter(Boolean).join(" "),
          category: body.category, location: body.location, sample: Boolean(body.sample),
          quantity: 0, late: 0, soon: 0, undated: 0,
          dates: [...dates.entries()].sort(([a], [b]) => a.localeCompare(b)),
        };
        for (const [day, quantity] of item.dates) {
          item.quantity += quantity;
          if (!day) item.undated += quantity;
          else if (day < today) item.late += quantity;
          else if (day <= until) item.soon += quantity;
        }
        const custody=allocations.get(teamId);if(custody?.length){item.custody=custody;item.legacyQuantity=item.quantity-custody.reduce((sum,a)=>sum+a.quantity,0);}else if(resolveCustody)item.legacyQuantity=item.quantity;
        group.quantity += item.quantity; group.late += item.late;
        group.soon += item.soon; group.undated += item.undated;
        if (!Number.isSafeInteger(group.quantity)) throw Error("Bestand prüfen");
        group.items.push(item);
      }
    }
  } catch { return { ok: false, reason: "integrity" }; }
  const visible = [...groups.values()].filter(t => t.isActive || t.quantity > 0);
  for (const group of visible) group.items.sort((a, b) => Number(b.late > 0) - Number(a.late > 0) || collator.compare(a.title, b.title) || a.id.localeCompare(b.id));
  return { ok: true, unresolvedQuantity, groups: visible.sort((a, b) => Number(b.late > 0) - Number(a.late > 0) || collator.compare(a.name, b.name) || a.id.localeCompare(b.id)) };
}
