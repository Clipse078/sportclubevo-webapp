import "server-only";
import { prisma } from "@/lib/db/prisma";

export function closedStrategyLink(tenantId: string) {
  return { tenantId, clubStrategy: { tenantId, lifecycle: "Abgeschlossen" } };
}

// Called only after the current task has been authorised. Match the ancestor
// chain of sce_dev_guard_parent in one read. Return no identifiers or titles
// for ancestors the task reader might not have permission to open.
// UNION bounds traversal even if an earlier import contains a cycle.
export async function hasLockedTaskAncestor(tenantId: string, taskId: string): Promise<boolean> {
  const [result] = await prisma.$queryRaw<{ locked: boolean }[]>`
    WITH RECURSIVE chain AS (
      SELECT id, "parentTaskId", "contextId", status
      FROM "Task"
      WHERE "tenantId" = ${tenantId} AND id = ${taskId} AND "contextType" = 'TARGET'
      UNION
      SELECT p.id, p."parentTaskId", p."contextId", p.status
      FROM chain c JOIN "Task" p ON p.id = c."parentTaskId"
      WHERE p."tenantId" = ${tenantId} AND p."contextType" = 'TARGET'
    )
    SELECT NOT EXISTS (SELECT 1 FROM chain WHERE "parentTaskId" IS NULL)
      OR EXISTS (
        SELECT 1 FROM chain c
        LEFT JOIN "Target" g ON g.id = c."contextId" AND g."tenantId" = ${tenantId}
        WHERE (c.id <> ${taskId} AND c.status = 'DONE')
           OR g.id IS NULL OR g.status = 'COMPLETED'
           OR EXISTS (
             SELECT 1 FROM "ClubStrategyFocusTarget" f
             JOIN "ClubStrategy" s ON s.id = f."clubStrategyId" AND s."tenantId" = f."tenantId"
             WHERE f."tenantId" = ${tenantId} AND f."targetId" = g.id AND s.lifecycle = 'Abgeschlossen'
           )
      ) AS locked`;
  return result?.locked !== false;
}
