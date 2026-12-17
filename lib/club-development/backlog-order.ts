import "server-only";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { applyVisibilityFilter, buildVisibilityWhere } from "@/lib/visibility/visibility-filter";
import { sortInitiativeBacklogRows } from "./initiative-backlog";

type Revision = { id: string; updatedAt: string };
export class RankConflict extends Error {}

export function isRankOrder(input: unknown): input is Revision[] {
  return Array.isArray(input) && input.length > 1 &&
    input.every(row => row && typeof row.id === "string" && !!row.id.trim() &&
      typeof row.updatedAt === "string" && Number.isFinite(Date.parse(row.updatedAt))) &&
    new Set(input.map(row => row.id)).size === input.length;
}

export function planRanks(
  current: { id: string; updatedAt: Date; backlogPriority: number }[],
  order: Revision[],
) {
  if (!isRankOrder(order) || order.length !== current.length) throw new RankConflict();
  const byId = new Map(current.map(row => [row.id, row]));
  for (const row of order) {
    if (byId.get(row.id)?.updatedAt.toISOString() !== row.updatedAt) throw new RankConflict();
  }
  if (current.every((row, i) => row.id === order[i].id)) return [];

  // Reuse the existing score slots, separating ties only where needed.
  const scores = current.map(row => row.backlogPriority);
  for (let i = scores.length - 2; i >= 0; i--) {
    scores[i] = Math.max(scores[i], scores[i + 1] + 1);
  }
  const offset = Math.max(0, scores[0] - 2147483647);
  return order.flatMap(({id}, i) => {
    const priority = Math.max(scores[i] - offset, -2147483648 + order.length - 1 - i);
    return priority === byId.get(id)?.backlogPriority ? [] : [{id, priority}];
  });
}

export async function saveBacklogOrder(actor: ActorContext, order: Revision[]) {
  const tenantId = actor.tenantId;
  if (!tenantId || !actor.permissionKeys.includes(PERMISSIONS.INITIATIVES_MANAGE)) throw new RankConflict();
  return prisma.$transaction(async tx => {
    // Fail fast on overlapping saves for this club. The transaction releases the lock.
    const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${"sce:backlog:" + tenantId}::text, 0)) AS acquired
    `;
    if (!lock?.acquired) throw new RankConflict();
    const candidates = await tx.initiative.findMany({
      where: { tenantId, ...buildVisibilityWhere(actor) },
      select: {
        id:true, updatedAt:true, backlogPriority:true, visibilityScope:true, createdByUserId:true,
        visibleRoleRefs:true, visibleUserRefs:true, visibleTeamRefs:true, visibleOrgUnitRefs:true,
        visiblePersonRefs:true, visibleTargetGroupRefs:true,
      },
    });
    const visible = sortInitiativeBacklogRows(applyVisibilityFilter(candidates, actor));
    const changes = planRanks(visible, order);
    if (!changes.length) return 0;
    // Only IDs from the checked snapshot enter the parameterised bulk update.
    const count = await tx.$executeRaw`
      UPDATE "Initiative" AS i
      SET "backlogPriority" = r.priority, "updatedAt" = timezone('UTC', clock_timestamp())
      FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS r(id text, priority integer)
      WHERE i."tenantId" = ${tenantId} AND i.id = r.id
    `;
    if (count !== changes.length) throw new RankConflict();
    return count;
  }, { isolationLevel: "Serializable" });
}
