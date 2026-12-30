import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority } from "./mutation-authority";
import {loans} from "./inventory";
import {custodyDirectory} from "./season-custody";
import { buildTeamInventory, TEAM_INVENTORY_ARTICLE_LIMIT, TEAM_INVENTORY_TEAM_LIMIT, type TeamInventoryResult, type TeamInventorySource } from "./team-inventory";

/** Existing inventory + tenant-wide team authority; no broader team/coach grant. */
export async function readTeamInventory(ctx: Awaited<ReturnType<typeof inventoryContext>>): Promise<TeamInventoryResult> {
  if (!ctx.teams) notFound();
  const result = await prisma.$transaction(async tx => {
    if (!await currentOperationAuthority(tx, ctx.t, ctx.user, { material: true, teams: true,people:ctx.people })) notFound();
    const [teams, rows] = await Promise.all([
      tx.team.findMany({ where: { tenantId: ctx.t }, select: { id: true, name: true, isActive: true },
        orderBy: { id: "asc" }, take: TEAM_INVENTORY_TEAM_LIMIT + 1 }),
      tx.$queryRaw<TeamInventorySource[]>`
        SELECT id, jsonb_build_object('title',body->'title','variant',body->'variant',
          'category',body->'category','location',body->'location','archived',body->'archived',
          'sample',body->'sample','stock',body->'stock','lots',body->'lots') AS body
        FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
          WHERE tenant=${ctx.t} AND kind='stock' ORDER BY id,revision DESC) latest
        ORDER BY id LIMIT ${TEAM_INVENTORY_ARTICLE_LIMIT + 1}`,
    ]);
    const preliminary=buildTeamInventory(teams,rows,ctx.today);
    if(!preliminary.ok)return preliminary;
    const scoped=rows.flatMap(row=>loans(row.body).filter(l=>l.custody&&l.holder.startsWith("team:")));
    if(!scoped.length)return {...preliminary,groups:preliminary.groups.map(group=>({...group,items:group.items.map(item=>({...item,legacyQuantity:item.quantity}))}))};
    const resolve=await custodyDirectory(tx,ctx.t,scoped,ctx.people);
    return buildTeamInventory(teams,rows,ctx.today,resolve);
  }, { isolationLevel: "RepeatableRead" });
  const current = await inventoryContext();
  if (current.t !== ctx.t || current.user !== ctx.user || !current.teams || current.people!==ctx.people || current.today !== ctx.today ||
      !await currentOperationAuthority(prisma, ctx.t, ctx.user, { material: true, teams: true })) notFound();
  return result;
}
