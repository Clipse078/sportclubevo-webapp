import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority } from "./mutation-authority";
import { buildTeamInventory, TEAM_INVENTORY_ARTICLE_LIMIT, TEAM_INVENTORY_TEAM_LIMIT, type TeamInventoryGroup, type TeamInventoryResult, type TeamInventorySource } from "./team-inventory";

/** Existing inventory + tenant-wide team authority; no broader team/coach grant. */
export async function readTeamInventory(ctx: Awaited<ReturnType<typeof inventoryContext>>): Promise<TeamInventoryResult> {
  if (!ctx.teams) notFound();
  const result = await prisma.$transaction(async tx => {
    if (!await currentOperationAuthority(tx, ctx.t, ctx.user, { material: true, teams: true })) notFound();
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
    return buildTeamInventory(teams, rows, ctx.today);
  }, { isolationLevel: "RepeatableRead" });
  const current = await inventoryContext();
  if (current.t !== ctx.t || current.user !== ctx.user || !current.teams || current.today !== ctx.today ||
      !await currentOperationAuthority(prisma, ctx.t, ctx.user, { material: true, teams: true })) notFound();
  return result;
}

/**
 * Read-only cockpit material panel. This is deliberately restricted to the
 * existing material + tenant-wide team authority: a cockpit permission alone
 * never grants inventory access. Only the selected team's projection leaves
 * this server boundary; no other borrower names, quantities or records.
 */
export async function readCockpitTeamInventory(input: {
  tenantId: string; userId: string; teamId: string; today: string;
}): Promise<{ ok: true; group: TeamInventoryGroup | null } | { ok: false } | null> {
  const { tenantId, userId, teamId, today } = input;
  const holder = "team:" + teamId;
  if (!await currentOperationAuthority(prisma, tenantId, userId, { material: true, teams: true })) return null;
  const result = await prisma.$transaction(async tx => {
    if (!await currentOperationAuthority(tx, tenantId, userId, { material: true, teams: true })) return null;
    const team = await tx.team.findFirst({ where: { tenantId, id: teamId }, select: { id: true, name: true, isActive: true } });
    if (!team) return null;
    const rows = await tx.$queryRaw<TeamInventorySource[]>`
      SELECT id, jsonb_build_object('title',body->'title','variant',body->'variant',
        'category',body->'category','location',body->'location','archived',body->'archived',
        'sample',body->'sample','stock',body->'stock','lots',body->'lots') AS body
      FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
        WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision DESC) latest
      WHERE jsonb_exists(body->'stock'->'loans', ${holder}) OR
        body->'lots' @> jsonb_build_array(jsonb_build_object('holder', ${holder}::text))
      ORDER BY id LIMIT ${TEAM_INVENTORY_ARTICLE_LIMIT + 1}`;
    const projection = buildTeamInventory([team], rows, today);
    if (!projection.ok) return { ok: false } as const;
    return { ok: true, group: projection.groups[0] ?? null } as const;
  }, { isolationLevel: "RepeatableRead" });
  if (!result || !await currentOperationAuthority(prisma, tenantId, userId, { material: true, teams: true })) return null;
  return result;
}
