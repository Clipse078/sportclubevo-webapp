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
