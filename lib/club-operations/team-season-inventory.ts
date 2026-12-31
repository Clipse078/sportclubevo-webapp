import type { TeamInventoryGroup, TeamInventoryItem } from "./team-inventory";
import { shiftDay } from "./inventory";

export const UNASSIGNED_SEASON = "unassigned";
export function teamInventorySeasons(group: TeamInventoryGroup) {
  const values = new Map<string,string>();
  for (const item of group.items) for (const a of item.custody ?? []) if (a.teamSeasonId) values.set(a.teamSeasonId,a.season);
  return [...values].sort((a,b) => b[1].localeCompare(a[1],"de-CH") || a[0].localeCompare(b[0]));
}

/** Select current outstanding units by their verified allocation, never by
 * date inference. Legacy and broken season references remain explicitly unassigned. */
export function selectTeamInventorySeason(group: TeamInventoryGroup, season: string, today: string, verifiedSeasonId = ""): TeamInventoryGroup | null {
  if (!season) return group;
  if (season !== UNASSIGNED_SEASON && verifiedSeasonId!==season && !teamInventorySeasons(group).some(([id]) => id === season)) return null;
  const items: TeamInventoryItem[] = [];
  const until = shiftDay(today,6);
  for (const item of group.items) {
    const valid = item.custody?.filter(a => a.teamSeasonId) ?? [];
    const custody = valid.filter(a => a.teamSeasonId === season);
    const amounts = new Map<string,number>();
    if (season === UNASSIGNED_SEASON) {
      for (const [due,qty] of item.dates) amounts.set(due,qty);
      for (const a of valid) amounts.set(a.due,(amounts.get(a.due) ?? 0)-a.quantity);
    } else for (const a of custody) amounts.set(a.due,(amounts.get(a.due) ?? 0)+a.quantity);
    if ([...amounts.values()].some(n => !Number.isSafeInteger(n) || n < 0)) return null;
    const dates = [...amounts].filter(([,qty])=>qty>0).sort(([a],[b])=>a.localeCompare(b));
    const quantity = dates.reduce((sum,[,qty])=>sum+qty,0);
    if (!quantity) continue;
    const late = dates.reduce((sum,[due,qty])=>sum+(due && due<today?qty:0),0);
    const soon = dates.reduce((sum,[due,qty])=>sum+(due && due>=today && due<=until?qty:0),0);
    const undated = amounts.get("") ?? 0;
    items.push({...item, dates, quantity, late, soon, undated, custody, legacyQuantity:season===UNASSIGNED_SEASON?quantity:0});
  }
  return {...group,items,quantity:items.reduce((s,i)=>s+i.quantity,0),late:items.reduce((s,i)=>s+i.late,0),
    soon:items.reduce((s,i)=>s+i.soon,0),undated:items.reduce((s,i)=>s+i.undated,0)};
}

function cell(value:string|number){
  if(typeof value==="number")return String(value);
  const clean=value.replace(/[\u0000-\u001f\u007f-\u009f]/g," ");
  return '"'+(/^[\s\uFEFF]*[=+\-@]/u.test(clean)?"'"+clean:clean).replaceAll('"','""')+'"';
}
/** Aggregate export deliberately excludes person/allocation IDs and custodian labels. */
export function exportTeamSeasonCsv(group:TeamInventoryGroup,season:string,today:string){
  const selected=selectTeamInventorySeason(group,season,today);
  if(!selected || !selected.items.length)return null;
  const label=season===UNASSIGNED_SEASON?"Ohne gültige Saisonzuordnung":teamInventorySeasons(group).find(([id])=>id===season)?.[1]??"Alle Saisons";
  const rows=selected.items.flatMap(item=>item.dates.map(([due,qty])=>[today,group.name,label,item.title,item.category,item.location,item.sample?"Ja":"Nein",due,qty]));
  return "\uFEFF"+[["Stichtag","Team","Saison","Artikel","Kategorie","Standort","Testartikel","Rückgabe bis","Menge"],...rows].map(row=>row.map(cell).join(";")).join("\r\n")+"\r\n";
}
