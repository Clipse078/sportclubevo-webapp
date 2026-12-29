"use server";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority } from "./mutation-authority";
import { buildStockReport, buildTeamStockReport, STOCK_REPORT_LIMIT, type StockReportSource, type StockReportResult } from "./stock-report";
import { readTeamInventory } from "./team-inventory-reader";

/** Same Material authority as the article workspace. Binding the current
 * club/account prevents an abandoned tab exporting data from a new tenant. */
export async function exportStockReport(tenant: string, actor: string): Promise<StockReportResult> {
  const ctx = await inventoryContext();
  if (ctx.t !== tenant || ctx.user !== actor) notFound();
  const result = await prisma.$transaction(async tx => {
    if (!await currentOperationAuthority(tx, ctx.t, ctx.user, { material: true })) notFound();
    const rows = await tx.$queryRaw<StockReportSource[]>`
      SELECT (SELECT jsonb_object_agg(key,value) FROM jsonb_each(latest.body)
        WHERE key IN ('title','variant','category','location','archived','sample',
          'minimum','lastCount','stock','lots')) AS body
      FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
        WHERE tenant=${ctx.t} AND kind='stock' ORDER BY id,revision DESC) latest
      ORDER BY id LIMIT ${STOCK_REPORT_LIMIT + 1}`;
    return buildStockReport(rows, ctx.today);
  }, { isolationLevel: "RepeatableRead" });
  const current = await inventoryContext();
  if (current.t !== ctx.t || current.user !== ctx.user || current.today !== ctx.today ||
      !await currentOperationAuthority(prisma, ctx.t, ctx.user, { material: true })) notFound();
  return result;
}

export async function exportTeamStockReport(tenant: string, actor: string, team: string): Promise<StockReportResult> {
  const ctx = await inventoryContext();
  if (ctx.t !== tenant || ctx.user !== actor || !ctx.teams || typeof team !== "string" || !/^[\w-]{1,110}$/.test(team)) notFound();
  const result = await readTeamInventory(ctx);
  if (!result.ok) return result;
  const group = result.groups.find(item => item.id === team);
  if (!group) notFound();
  return buildTeamStockReport(group, ctx.today);
}
