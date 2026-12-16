import "server-only";

import {
  DevelopmentSprintStatus,
  Prisma,
  TaskStatus,
  VisibilityScope,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { CD_SPRINT_API_COPY } from "@/lib/club-development/product-copy";

export type SprintMembershipDbClient = Pick<
  Prisma.TransactionClient,
  "developmentSprint" | "developmentSprintTaskMembership" | "task"
>;

export class SprintServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SprintServiceError";
  }
}

export async function createDevelopmentSprint(
  tenantId: string,
  actorUserId: string,
  input: {
    title: string;
    slug?: string;
    goal?: string | null;
    status?: DevelopmentSprintStatus;
    owner?: string | null;
    ownerPersonId?: string | null;
    startsAt?: Date | null;
    endsAt?: Date | null;
    visibilityScope?: VisibilityScope;
  },
) {
  const title = input.title.trim();
  if (!title) throw new SprintServiceError("Titel ist erforderlich.");
  if ([input.startsAt, input.endsAt].some(date => date && !Number.isFinite(date.getTime())) ||
      (input.startsAt && input.endsAt && input.endsAt < input.startsAt)) {
    throw new SprintServiceError("Bitte den Zeitraum prüfen.");
  }
  const ownerPersonId = input.ownerPersonId?.trim() || null;
  let owner = input.owner?.trim() || null;
  if (ownerPersonId) {
    const person = await prisma.person.findFirst({
      where: { tenantId, id: ownerPersonId, isActive: true },
      select: { displayName: true, firstName: true, lastName: true },
    });
    if (!person) throw new SprintServiceError("Person ist nicht verfügbar.");
    owner = person.displayName?.trim() || [person.firstName, person.lastName].join(" ").trim();
  }
  const slug =
    (input.slug ?? "").trim() ||
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  const collision = await prisma.developmentSprint.findFirst({
    where: { tenantId, slug },
    select: { id: true },
  });
  if (collision) throw new SprintServiceError(`Slug "${slug}" ist bereits vergeben.`);

  return prisma.developmentSprint.create({
    data: {
      tenantId,
      slug,
      title,
      goal: input.goal?.trim() || null,
      status: input.status ?? DevelopmentSprintStatus.PLANNED,
      owner,
      ownerPersonId,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      visibilityScope: input.visibilityScope ?? VisibilityScope.ORGANISATION,
      createdByUserId: actorUserId,
    },
  });
}

export async function updateDevelopmentSprint(
  tenantId: string,
  sprintId: string,
  input: Partial<{
    title: string;
    goal: string | null;
    status: DevelopmentSprintStatus;
    owner: string | null;
    ownerPersonId: string | null;
    startsAt: Date | null;
    endsAt: Date | null;
    visibilityScope: VisibilityScope;
  }>,
) {
  const existing = await prisma.developmentSprint.findFirst({
    where: { id: sprintId, tenantId },
    select: { id: true },
  });
  if (!existing) throw new SprintServiceError(CD_SPRINT_API_COPY.phaseNotFound);

  return prisma.developmentSprint.update({
    where: { id: sprintId },
    data: {
      title: input.title?.trim(),
      goal: input.goal !== undefined ? input.goal?.trim() || null : undefined,
      status: input.status,
      owner: input.owner !== undefined ? input.owner?.trim() || null : undefined,
      ownerPersonId:
        input.ownerPersonId !== undefined ? input.ownerPersonId?.trim() || null : undefined,
      startsAt: input.startsAt !== undefined ? input.startsAt : undefined,
      endsAt: input.endsAt !== undefined ? input.endsAt : undefined,
      visibilityScope: input.visibilityScope,
    },
  });
}

export async function assertTaskInTenant(
  tenantId: string,
  taskId: string,
  client: SprintMembershipDbClient = prisma,
) {
  const task = await client.task.findFirst({
    where: { id: taskId, tenantId },
    select: { id: true, contextType: true, contextId: true },
  });
  if (!task) throw new SprintServiceError("Aufgabe nicht gefunden.");
  return task;
}

export async function addTaskToSprint(
  tenantId: string,
  sprintId: string,
  taskId: string,
  client: SprintMembershipDbClient = prisma,
) {
  const sprint = await client.developmentSprint.findFirst({
    where: { id: sprintId, tenantId },
    select: { id: true, status: true },
  });
  if (!sprint) throw new SprintServiceError(CD_SPRINT_API_COPY.phaseNotFound);
  await assertTaskInTenant(tenantId, taskId, client);

  if (sprint.status === "COMPLETED") throw new SprintServiceError(CD_SPRINT_API_COPY.completedPhasesCannotBePlanned);
  const active = await client.developmentSprintTaskMembership.findFirst({
    where: { tenantId, sprintId, taskId, removedAt: null },
    select: { id: true },
  });
  if (active) throw new SprintServiceError(CD_SPRINT_API_COPY.taskAlreadyInPhase);

  const otherSprint = await client.developmentSprintTaskMembership.findFirst({
    where: {
      tenantId,
      taskId,
      removedAt: null,
      sprintId: { not: sprintId },
    },
    select: { sprint: { select: { title: true } } },
  });
  if (otherSprint) {
    throw new SprintServiceError(CD_SPRINT_API_COPY.taskAlreadyInOtherPhase(otherSprint.sprint.title));
  }

  const revived = await client.developmentSprintTaskMembership.findFirst({
    where: { tenantId, sprintId, taskId },
    orderBy: { addedAt: "desc" },
  });
  if (revived?.removedAt) {
    return client.developmentSprintTaskMembership.update({
      where: { id: revived.id },
      data: {
        removedAt: null,
        addedAt: new Date(),
        addedAfterSprintStart: sprint.status === DevelopmentSprintStatus.ACTIVE,
      },
    });
  }

  return client.developmentSprintTaskMembership.create({
    data: {
      tenantId,
      sprintId,
      taskId,
      addedAfterSprintStart: sprint.status === DevelopmentSprintStatus.ACTIVE,
    },
  });
}

export async function removeTaskFromSprint(
  tenantId: string,
  sprintId: string,
  taskId: string,
  removedAt: Date = new Date(),
) {
  const updated = await prisma.developmentSprintTaskMembership.updateMany({
    where: { tenantId, sprintId, taskId, removedAt: null },
    data: { removedAt },
  });
  if (updated.count === 0) throw new SprintServiceError(CD_SPRINT_API_COPY.taskNotInPhase);
}

export async function listActiveSprintMemberships(tenantId: string, sprintId: string) {
  return prisma.developmentSprintTaskMembership.findMany({
    where: { tenantId, sprintId, removedAt: null },
    orderBy: { addedAt: "asc" },
  });
}

export type BulkAddTaskRejection = {
  taskId: string;
  code: "FORBIDDEN" | "NOT_FOUND" | "IN_TARGET_SPRINT" | "OTHER_SPRINT" | "INELIGIBLE" | "WRONG_TENANT";
  message: string;
};

export type BulkAddTasksToSprintResult = {
  addedCount: number;
  addedTaskIds: string[];
  rejected: BulkAddTaskRejection[];
  partial: boolean;
};

async function insertSprintMembership(
  tx: Prisma.TransactionClient,
  tenantId: string,
  sprint: { id: string; status: DevelopmentSprintStatus },
  taskId: string,
) {
  const active = await tx.developmentSprintTaskMembership.findFirst({
    where: { tenantId, sprintId: sprint.id, taskId, removedAt: null },
    select: { id: true },
  });
  if (active) return { kind: "duplicate" as const };

  const other = await tx.developmentSprintTaskMembership.findFirst({
    where: {
      tenantId,
      taskId,
      removedAt: null,
      sprintId: { not: sprint.id },
    },
    select: { id: true, sprint: { select: { title: true } } },
  });
  if (other) {
    return {
      kind: "other_sprint" as const,
      sprintTitle: other.sprint.title,
    };
  }

  const revived = await tx.developmentSprintTaskMembership.findFirst({
    where: { tenantId, sprintId: sprint.id, taskId },
    orderBy: { addedAt: "desc" },
  });
  if (revived?.removedAt) {
    await tx.developmentSprintTaskMembership.update({
      where: { id: revived.id },
      data: {
        removedAt: null,
        addedAt: new Date(),
        addedAfterSprintStart: sprint.status === DevelopmentSprintStatus.ACTIVE,
      },
    });
    return { kind: "added" as const };
  }

  await tx.developmentSprintTaskMembership.create({
    data: {
      tenantId,
      sprintId: sprint.id,
      taskId,
      addedAfterSprintStart: sprint.status === DevelopmentSprintStatus.ACTIVE,
    },
  });
  return { kind: "added" as const };
}

export async function bulkAddTasksToSprint(
  tenantId: string,
  sprintId: string,
  rawTaskIds: readonly string[],
  validateTask: (taskId: string) => Promise<
    | { ok: true; status: TaskStatus }
    | { ok: false; code: BulkAddTaskRejection["code"] }
  >,
): Promise<BulkAddTasksToSprintResult> {
  const sprint = await prisma.developmentSprint.findFirst({
    where: { id: sprintId, tenantId },
    select: { id: true, status: true },
  });
  if (!sprint) throw new SprintServiceError(CD_SPRINT_API_COPY.phaseNotFound);
  if (sprint.status === DevelopmentSprintStatus.COMPLETED) {
    throw new SprintServiceError(CD_SPRINT_API_COPY.completedPhasesCannotBePlanned);
  }

  const taskIds = [...new Set(rawTaskIds.map((id) => id.trim()).filter(Boolean))];
  const rejected: BulkAddTaskRejection[] = [];
  const addedTaskIds: string[] = [];

  // Resolve access outside the transaction so the pool need not borrow a second connection.
  const checks = new Map<string, Awaited<ReturnType<typeof validateTask>>>();
  for (const id of taskIds) checks.set(id, await validateTask(id));
  await prisma.$transaction(async (tx) => {
    const current = await tx.developmentSprint.findFirst({where:{tenantId,id:sprintId}, select:{id:true,status:true}});
    if (!current || current.status === "COMPLETED") throw new SprintServiceError(CD_SPRINT_API_COPY.completedPhasesCannotBePlanned);
    for (const taskId of taskIds) {
      const validation = checks.get(taskId)!;
      if (!validation.ok) {
        rejected.push({
          taskId,
          code: validation.code,
          message:
            validation.code === "FORBIDDEN"
              ? "Aufgabe nicht sichtbar."
              : validation.code === "NOT_FOUND"
                ? "Aufgabe nicht gefunden."
                : validation.code === "IN_TARGET_SPRINT"
                  ? CD_SPRINT_API_COPY.taskAlreadyInPhase
                  : validation.code === "OTHER_SPRINT"
                    ? CD_SPRINT_API_COPY.taskAlreadyInOtherPhaseShort
                    : validation.code === "INELIGIBLE"
                      ? "Aufgabe kann nicht mehr geplant werden."
                      : "Aufgabe gehört nicht zu diesem Verein.",
        });
        continue;
      }

      if (validation.status === TaskStatus.DONE || validation.status === TaskStatus.CANCELLED) {
        rejected.push({
          taskId,
          code: "INELIGIBLE",
          message: "Abgeschlossene oder abgebrochene Aufgaben können nicht geplant werden.",
        });
        continue;
      }

      const inserted = await insertSprintMembership(tx, tenantId, current, taskId);
      if (inserted.kind === "duplicate") {
        rejected.push({
          taskId,
          code: "IN_TARGET_SPRINT",
          message: CD_SPRINT_API_COPY.taskAlreadyInPhase,
        });
        continue;
      }
      if (inserted.kind === "other_sprint") {
        rejected.push({
          taskId,
          code: "OTHER_SPRINT",
          message: CD_SPRINT_API_COPY.taskAlreadyInOtherPhase(inserted.sprintTitle),
        });
        continue;
      }
      addedTaskIds.push(taskId);
    }
  }, { isolationLevel: "Serializable" });

  return {
    addedCount: addedTaskIds.length,
    addedTaskIds,
    rejected,
    partial: addedTaskIds.length > 0 && rejected.length > 0,
  };
}

/** Move all selected memberships, or none if the source or destination changed. */
export async function movePhaseTasks(tenantId:string, sourceId:string, destinationId:string|null, ids:string[]) {
  if (!ids.length || sourceId === destinationId) throw new SprintServiceError("Bitte eine andere Phase wählen.");
  const taskIds = [...new Set(ids)];
  const phases = destinationId ? [sourceId, destinationId] : [sourceId];
  await prisma.$transaction(async tx => {
    const open = await tx.developmentSprint.findMany({
      where:{tenantId,id:{in:phases},status:{in:["ACTIVE","PLANNED"]}},select:{id:true,status:true},
    });
    if(open.length !== phases.length) throw new SprintServiceError("Die Phase ist nicht mehr verfügbar.");
    const removed = await tx.developmentSprintTaskMembership.updateMany({
      where:{tenantId,sprintId:sourceId,removedAt:null,taskId:{in:taskIds}},data:{removedAt:new Date()},
    });
    if(removed.count !== taskIds.length) throw new SprintServiceError("Die Zuordnung wurde geändert. Bitte neu laden.");
    if(!destinationId) return;
    const target = open.find(p=>p.id===destinationId)!;
    const eligible = await tx.task.count({where:{tenantId,id:{in:taskIds},status:{notIn:["DONE","CANCELLED"]}}});
    if(eligible!==taskIds.length) throw new SprintServiceError("Nur offene Aufgaben können verschoben werden.");
    await attachTransferredTasks(tx, tenantId, target, taskIds);
  },{isolationLevel:"Serializable"});
}

/** Caller verifies the tasks, destination and tenant in the same transaction. */
export async function attachTransferredTasks(
  tx: Prisma.TransactionClient,
  tenantId: string,
  target: { id: string; status: DevelopmentSprintStatus },
  taskIds: string[],
) {
  const destinationId = target.id;
  const existing = await tx.developmentSprintTaskMembership.findMany({
    where: { tenantId, taskId: { in: taskIds }, OR: [{ sprintId: destinationId }, { removedAt: null }] },
    select: { id: true, taskId: true, removedAt: true },
    orderBy: { addedAt: "desc" },
  });
  if (existing.some((row) => !row.removedAt)) throw new SprintServiceError("Eine Aufgabe ist bereits eingeplant.");
  const revive = new Map<string, string>();
  for (const row of existing) if (!revive.has(row.taskId)) revive.set(row.taskId, row.id);
  const data = { addedAfterSprintStart: target.status === "ACTIVE", addedAt: new Date(), removedAt: null };
  if (revive.size) {
    const restored = await tx.developmentSprintTaskMembership.updateMany({
      where: { tenantId, sprintId: destinationId, id: { in: [...revive.values()] }, removedAt: { not: null } },
      data,
    });
    if (restored.count !== revive.size) throw new SprintServiceError("Die Zuordnung wurde geändert. Bitte neu laden.");
  }
  const fresh = taskIds.filter((id) => !revive.has(id));
  if (fresh.length) await tx.developmentSprintTaskMembership.createMany({
    data: fresh.map((taskId) => ({ tenantId, taskId, sprintId: destinationId, ...data })),
  });
}
