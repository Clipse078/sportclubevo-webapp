import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority } from "./mutation-authority";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { buildStockReport, STOCK_REPORT_LIMIT, type ReportFilter, type StockReportSource } from "./inventory-report";

type Context = Awaited<ReturnType<typeof inventoryContext>>;
/** Current canonical stock only. Reports never resolve holder names or include personal data. */
export async function readInventoryReport(ctx: Context, filter: ReportFilter, auditExport = false) {
  const result = await prisma.$transaction(async tx => {
    if (!await currentOperationAuthority(tx, ctx.t, ctx.user, { material: true })) notFound();
    const rows = await tx.$queryRaw<StockReportSource[]>`
      SELECT id, jsonb_build_object('title',body->'title','variant',body->'variant','category',body->'category',
        'location',body->'location','minimum',body->'minimum','archived',body->'archived','sample',body->'sample',
        'stock',body->'stock','lots',body->'lots','lastCount',body->'lastCount') AS body
      FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
        WHERE tenant=${ctx.t} AND kind='stock' ORDER BY id,revision DESC) latest
      ORDER BY id LIMIT ${STOCK_REPORT_LIMIT + 1}`;
    const report = buildStockReport(rows, ctx.today, filter);
    if (auditExport && report.ok && report.rows.length) {
      await writeAuditRecord(tx, { tenantId: ctx.t, actorUserId: ctx.user, moduleKey: "material",
        entityType: "StockReport", entityId: "current", action: "EXPORT_PREPARED", metadataJson: {
          status: filter.status, filtered: Boolean(filter.query), rowCount: report.rows.length, day: report.day,
        } });
    }
    return report;
  }, { isolationLevel: "RepeatableRead" });
  const current = await inventoryContext();
  if (current.t !== ctx.t || current.user !== ctx.user || current.today !== ctx.today ||
      !await currentOperationAuthority(prisma, ctx.t, ctx.user, { material: true })) notFound();
  return result;
}
