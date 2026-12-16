import "server-only";
import { TaskForbiddenError } from "@/lib/tasks/errors";

import { TaskContextType } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { resolveTenantBranding } from "@/lib/tenant-runtime/branding";
import { getMeetingApprovalWorkspaceData } from "@/lib/meetings/meeting-approval-workspace-data";
import {
  buildMeetingProtocolDocument,
  mapContextTaskToProtocolRow,
  type MeetingProtocolDocumentModel,
  type MeetingProtocolTaskRow,
} from "@/lib/meetings/meeting-protocol-document";
import type { MeetingLiveData, MeetingSubEntities } from "@/lib/meetings/queries";
import { listMeetingTaskPages } from "./list-meeting-task-pages";
import { getTaskServiceContext } from "@/lib/tasks/server-context";
import type { ContextRelatedTaskSummaryDto } from "@/lib/tasks/context-related-task-types";
import { formatDateShort, type TenantFormatConfig } from "@/lib/tenant-runtime/formatters";

function mapTaskSummary(
  task: ContextRelatedTaskSummaryDto,
  cfg: TenantFormatConfig,
  contextReference: string | null,
): MeetingProtocolTaskRow {
  return mapContextTaskToProtocolRow({
    id: task.id,
    title: task.title,
    status: task.status,
    dueAt: task.dueAt ? formatDateShort(task.dueAt, cfg) : null,
    assignees: task.assignees.map((a) => ({
      firstName: a.firstName,
      lastName: a.lastName,
    })),
    contextReference,
  });
}

async function loadAuthorizedTasks(
  ctx: Awaited<ReturnType<typeof getTaskServiceContext>>,
  type: typeof TaskContextType.MEETING | typeof TaskContextType.MEETING_DECISION,
  id: string,
  cfg: TenantFormatConfig,
  reference: string,
): Promise<MeetingProtocolTaskRow[]> {
  if (!ctx) return [];
  try {
    const tasks = await listMeetingTaskPages(ctx, type, id);
    return tasks.map(task => mapTaskSummary(task, cfg, reference));
  } catch (error) {
    if (error instanceof TaskForbiddenError) return [];
    throw error;
  }
}

async function loadAuthorizedDecisionTasks(
  ctx: Awaited<ReturnType<typeof getTaskServiceContext>>,
  { decisions }: MeetingSubEntities,
  cfg: TenantFormatConfig,
) {
  const byDecisionId: Record<string, MeetingProtocolTaskRow[]> = {};
  if (!ctx) return byDecisionId;
  // Avoid opening a database request for every decision at once.
  const batchSize = 4;
  for (let offset = 0; offset < decisions.length; offset += batchSize) {
    await Promise.all(decisions.slice(offset, offset + batchSize).map(async decision => {
      byDecisionId[decision.id] = await loadAuthorizedTasks(
        ctx, TaskContextType.MEETING_DECISION, decision.id, cfg, "Beschluss: " + decision.title,
      );
    }));
  }
  return byDecisionId;
}

export async function loadMeetingProtocolDocumentModel(input: {
  actor: ActorContext;
  meeting: MeetingLiveData;
  subEntities: MeetingSubEntities;
  exportedAt?: Date;
}): Promise<MeetingProtocolDocumentModel | null> {
  const tenantId = input.actor.tenantId;
  if (!tenantId) return null;

  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId },
    select: {
      name: true,
      logoUrl: true,
      primaryColor: true,
      secondaryColor: true,
      locale: true,
      timezone: true,
    },
  });
  if (!tenant) return null;

  const branding = resolveTenantBranding(tenant);
  const cfg: TenantFormatConfig = { locale: tenant.locale, timezone: tenant.timezone };

  const decisionApproverIds: Record<string, unknown> = {};
  for (const decision of input.subEntities.decisions) {
    if (decision.approvalRequired) {
      decisionApproverIds[decision.id] = decision.approverPersonIds;
    }
  }

  const taskContext = getTaskServiceContext();
  const [approvalData, meetingTasks, decisionTasksByDecisionId] = await Promise.all([
    getMeetingApprovalWorkspaceData({
      tenantId,
      meetingId: input.meeting.id,
      protocolApproverPersonIds: input.meeting.protocolApproverPersonIds,
      decisionApproverIdsByDecisionId: decisionApproverIds,
    }),
    taskContext.then(ctx => loadAuthorizedTasks(ctx, TaskContextType.MEETING, input.meeting.id, cfg, "Sitzung")),
    taskContext.then(ctx => loadAuthorizedDecisionTasks(ctx, input.subEntities, cfg)),
  ]);

  return buildMeetingProtocolDocument({
    meeting: input.meeting,
    subEntities: input.subEntities,
    tenant: {
      name: tenant.name,
      logoUrl: branding.logoUrl,
      primaryColor: branding.primaryColor,
      locale: tenant.locale,
      timezone: tenant.timezone,
    },
    exportedAt: input.exportedAt ?? new Date(),
    protocolVotes: approvalData.protocolVotes,
    decisionVotesByDecisionId: approvalData.decisionVotesByDecisionId,
    meetingTasks,
    decisionTasksByDecisionId,
  });
}
