import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority } from "./mutation-authority";
import { buildCatalog, catalogTeamHoldings, buildCatalogDistribution, CATALOG_LIMIT, CATALOG_TEAM_LIMIT, type CatalogSource, type CatalogFilter, type CatalogView } from "./stock-catalog";

/** Existing material authority and one bounded, repeatable snapshot of canonical stock. */
export async function readStockCatalog(ctx: Awaited<ReturnType<typeof inventoryContext>>, filter: CatalogFilter): Promise<CatalogView> {
  const result = await prisma.$transaction(async tx => {
    if (!await currentOperationAuthority(tx, ctx.t, ctx.user, { material: true, teams: ctx.teams })) notFound();
    const rows = await tx.$queryRaw<CatalogSource[]>`
      SELECT id, jsonb_build_object('title',body->'title','variant',body->'variant','category',body->'category',
        'location',body->'location','minimum',body->'minimum','archived',body->'archived','sample',body->'sample',
        'stock',body->'stock','lots',body->'lots','trackingMode',body->'trackingMode','serialNumber',body->'serialNumber') AS body
      FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
        WHERE tenant=${ctx.t} AND kind='stock' ORDER BY id,revision DESC) latest
      ORDER BY id LIMIT ${CATALOG_LIMIT + 1}`;
    // jsonb_build_object includes JSON null for missing optional legacy keys.
    for (const {body} of rows) {
      if (body.lots === null) delete body.lots;
      if (body.variant === null) delete body.variant;
      if(body.trackingMode===null)delete body.trackingMode;
      if(body.serialNumber===null)delete body.serialNumber;
    }
    const view = buildCatalog(rows, filter);
    if (!view.ok || !view.selected || !ctx.teams) return view;
    const selected = rows.find(row => row.id === view.selected?.id)!;
    try {
      const holdings = catalogTeamHoldings(selected);
      if (holdings.size > CATALOG_TEAM_LIMIT) return { ok: false, reason: "limit" } as const;
      const teams = holdings.size ? await tx.team.findMany({ where: { tenantId: ctx.t, id: { in: [...holdings.keys()] } },
        select: { id:true, name:true, isActive:true } }) : [];
      return { ...view, distribution: buildCatalogDistribution(holdings, teams) };
    } catch { return { ok: false, reason: "integrity" } as const; }
  }, { isolationLevel: "RepeatableRead" });
  const current = await inventoryContext();
  if (current.t !== ctx.t || current.user !== ctx.user || current.teams !== ctx.teams || current.today !== ctx.today ||
      !await currentOperationAuthority(prisma, ctx.t, ctx.user, { material: true, teams: ctx.teams })) notFound();
  return result;
}
