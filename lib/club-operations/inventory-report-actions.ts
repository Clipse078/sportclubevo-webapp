"use server";
import { notFound } from "next/navigation";
import { inventoryContext } from "./access";
import { readInventoryReport } from "./inventory-report-reader";
import { exportStockCsv, parseReportFilter } from "./inventory-report";

export async function downloadInventoryReport(tenant: string, actor: string, status: unknown, query: unknown) {
  const ctx = await inventoryContext();
  if (ctx.t !== tenant || ctx.user !== actor) notFound();
  const result = await readInventoryReport(ctx, parseReportFilter(status, query), true);
  if (!result.ok || !result.rows.length) return { ok: false as const };
  return { ok: true as const, csv: exportStockCsv(result), filename: "material-inventar-" + result.day + ".csv" };
}

export async function downloadTeamInventoryReport(tenant:string,actor:string,team:string,season:string) {
  const { readTeamInventory } = await import("./team-inventory-reader");
  const { exportTeamSeasonCsv } = await import("./team-season-inventory");
  const ctx=await inventoryContext();
  if(ctx.t!==tenant||ctx.user!==actor||!ctx.teams||!/^[\w-]{1,110}$/.test(team)||typeof season!=="string"||!/^([\w-]{1,110})?$/.test(season))notFound();
  const result=await readTeamInventory(ctx,{team,season});
  const group=result.ok?result.groups.find(g=>g.id===team):undefined;
  const csv=group?exportTeamSeasonCsv(group,season,ctx.today):null;
  return csv?{ok:true as const,csv,filename:"material-team-"+ctx.today+".csv"}:{ok:false as const};
}

/** Cockpit exports use the same bounded, selected-team query and audited authority as the displayed page. */
export async function downloadCockpitTeamInventoryReport(tenant:string,actor:string,team:string,season:string) {
  const {readCockpitTeamInventory}=await import("./team-inventory-reader");
  const {exportTeamSeasonCsv}=await import("./team-season-inventory");
  const ctx=await inventoryContext();
  if(ctx.t!==tenant||ctx.user!==actor||!ctx.teams||!/^[\w-]{1,110}$/.test(team)||typeof season!=="string"||!/^([\w-]{1,110})?$/.test(season))notFound();
  const result=await readCockpitTeamInventory(ctx,team,season);
  const group=result.ok?result.groups.find(g=>g.id===team):undefined;
  const csv=group?exportTeamSeasonCsv(group,season,ctx.today):null;
  return csv?{ok:true as const,csv,filename:"material-team-"+ctx.today+".csv"}:{ok:false as const};
}
