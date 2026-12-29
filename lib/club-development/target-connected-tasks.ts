import { resolveTenantPublicReferenceDisplay } from "@/lib/tenant-public-reference/sce-tenant-public-reference";
import "server-only";

import { type TaskStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { taskWorkspaceHref } from "@/lib/tasks/task-navigation";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { TASK_STATUS_LABELS } from "@/lib/tasks/management-labels";
import { orderedVisibleTasks, taskRanks } from "./goal-task-order";
import { computeTargetDeliveryProgress } from "./vereinsentwicklung-workspace-progress";

export type TargetConnectedTaskRow = {
  publicReference?: string | null;
  id: string;
  title: string;
  priority?: import("@prisma/client").TaskPriority;
  status: TaskStatus;
  statusLabel: string;
  dueAt?: string | null;
  people?: { name: string; imageUrl: string | null; resolvedPerson?: boolean }[];
  responsibleLabel: string | null;
  href: string;
};

export async function loadTargetConnectedTasks(actor: ActorContext, targetId: string, returnTo: string) {
  return (await loadTargetTaskOverview(actor, targetId, returnTo)).connectedTasks;
}

export async function loadTargetTaskOverview(actor: ActorContext, targetId: string, returnTo: string) {
  const targetDelivery = await computeTargetDeliveryProgress(actor, targetId);
  const connectedTasks = await loadVisibleTaskRows(actor, targetDelivery.contributingTaskIds, returnTo);
  if (actor.tenantId && connectedTasks.length > 1) {
    const orderedIds = orderedVisibleTasks(connectedTasks.map(t => t.id), await taskRanks(prisma, actor.tenantId, targetId));
    const positions = new Map(orderedIds.map((id, index) => [id, index]));
    connectedTasks.sort((a, b) => positions.get(a.id)! - positions.get(b.id)!);
  }
  return { connectedTasks, targetDelivery };
}

/** Only pass task IDs from the actor-scoped delivery index. */
export async function loadVisibleTaskRows(
  actor: ActorContext,
  taskIds: string[],
  returnTo: string,
): Promise<TargetConnectedTaskRow[]> {
  const tenantId = actor.tenantId;
  if (!tenantId) return [];


  if (taskIds.length === 0) return [];

  const rows = await prisma.task.findMany({
    where: { tenantId, id: { in: taskIds } },
    select: {
      id: true,
      tenantPublicNumber: true, scePublicNumber: true, tenant: { select: { publicReferenceShortCode: true } },
      title: true,
      priority: true, status: true, dueAt:true,
      assignees: {
        select: {
          user: { select: { firstName: true, lastName: true, isActive: true, tenantMemberships: { where: { tenantId, isActive: true }, select: { id: true }, take: 1 }, person: { select: {tenantId:true, isActive:true, firstName:true, lastName:true, imageUrl:true} } } },
        },
      },
    },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
  });

  const byId = new Map(rows.map((row) => [row.id, row]));

  return taskIds
    .map((id) => byId.get(id))
    .filter((row): row is NonNullable<typeof row> => Boolean(row))
    .map((row) => {
      const people = row.assignees.map(({user}) => {
        const person = user.isActive && user.person?.isActive && user.person.tenantId === tenantId
          ? user.person : null;
        const name = [person?.firstName, person?.lastName].join(" ").trim()
          || [user.firstName, user.lastName].join(" ").trim();
        return {name, imageUrl:person?.imageUrl ?? null, resolvedPerson:!!person && user.tenantMemberships.length > 0};
      });
      return {
        id: row.id,
        publicReference: resolveTenantPublicReferenceDisplay({tenantShortCode:row.tenant?.publicReferenceShortCode,tenantPublicNumber:row.tenantPublicNumber,legacyScePublicNumber:row.scePublicNumber}),
        title: row.title,
        priority: row.priority, status: row.status, dueAt:row.dueAt?.toISOString() ?? null,
        statusLabel: TASK_STATUS_LABELS[row.status] ?? row.status,
        responsibleLabel: people[0]?.name || null,
        people,
        href: taskWorkspaceHref(row.id, { returnTo }),
      };
    });
}