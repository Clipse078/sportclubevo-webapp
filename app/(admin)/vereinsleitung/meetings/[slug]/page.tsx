import { dashboardStartup } from "@/lib/dashboard/preview-startup";
import { capacityPreview } from "@/lib/db/preview-capacity";
﻿import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { notFound, redirect } from "next/navigation";
import { getMeetingBySlug, getMeetingSubEntities } from "@/lib/meetings/queries";
import { getMeetingApprovalWorkspaceData } from "@/lib/meetings/meeting-approval-workspace-data";
import { resolvePersonIdForUser } from "@/lib/meetings/meeting-person-payload";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { MeetingTaskPanelProps as ContextRelatedTasksPanelProps } from "@/components/admin/meetings/workspace/MeetingPendenzenPanel";
import VereinsleitungMeetingDetail from "@/components/admin/vereinsleitung/VereinsleitungMeetingDetail";

import { MeetingWorkspaceDirtyShell } from "@/components/admin/meetings/workspace/MeetingWorkspaceDirtyShell";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { loadContextualTaskCreateView } from "@/lib/tasks/load-contextual-task-create-view";
import { TaskContextType } from "@prisma/client";
import { loadMeetingPendenzenSnapshot } from "@/lib/meetings/load-meeting-pendenzen";
import { countAgendaLinkedTasksByAgendaId } from "@/lib/meetings/agenda-linked-task-state";
import { listAgendaLinkedTaskSummaries } from "@/lib/meetings/meeting-traktandum-tasks";
import { serializeAgendaLinkedTaskSummaries } from "@/lib/meetings/agenda-linked-tasks-serialization";
import { loadMeetingActionOriginMap } from "@/lib/meetings/meeting-outcome-origin";
import { PageShell } from "@/components/ui/page/PageShell";
import { DetailPagePattern } from "@/components/ui/patterns/DetailPagePattern";
import { getActiveTenant, requireActiveTenantId } from "@/lib/tenants/active-tenant";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";

type MeetingDetailPageProps = {
  params: Promise<{ slug: string }>;
};

async function loadMeetingDetail({ params }: MeetingDetailPageProps) {
  // Measure the authenticated server data load, only in an isolated Preview.
  const start = capacityPreview() ? performance.now() : null;
  const phases: Record<string, number> = {};
  const mark = (key: string) => {
    if (start !== null) phases[key] = Math.round(performance.now() - start);
  };
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  mark("session");
  const { slug } = await params;
  const tenantId = await requireActiveTenantId();
  const [actor, tenant] = await Promise.all([getActorContext(session.user, tenantId), getActiveTenant()]);

  mark("actor");
  // 404-masking: null if actor cannot see this meeting
  const dbMeeting = await getMeetingBySlug(slug, actor);
  if (!dbMeeting) notFound();

  mark("meeting");
  // Do not start dependent reads until the tenant and meeting visibility checks pass.
  const pageTitle = dbMeeting.title;
  const canManage = actor.permissionKeys.includes(PERMISSIONS.MEETINGS_MANAGE);
  const fmtCfg: TenantFormatConfig = {
    locale: tenant?.locale ?? "de-CH",
    timezone: tenant?.timezone ?? "Europe/Zurich",
  };
  const taskPanelLocale = fmtCfg.locale ?? "de-CH";
  const taskPanelTimeZone = fmtCfg.timezone ?? "Europe/Zurich";

  const entities = getMeetingSubEntities(dbMeeting.id, actor.tenantId);
  const taskContext = actor.permissionKeys.includes(PERMISSIONS.TASKS_VIEW) && session.user.id
    ? buildTaskServiceContextForActor(session.user.id, tenantId)
    : Promise.resolve(null);

  const timed = async <T,>(name: string, read: Promise<T>) => {
    const result = await read;
    mark(name);
    return result;
  };

  // Each branch waits only for its own inputs. Keep every branch in the same
  // rejection boundary so a failed permission read cannot render partial data.
  const [
    subEntities, actorPersonId, canDelete, approvalWorkspaceData, meetingTaskCreateView,
    pendenzenSnapshot, linkedTasks, meetingActionOrigins,
  ] = await Promise.all([
    timed("entities", entities),
    actor.tenantId && session.user.id ? resolvePersonIdForUser(actor.tenantId, session.user.id) : null,
    createEffectivePermissionResolver(prisma).hasTenantDeletionAuthority({
      userId: session.user.id,
      permission: PERMISSIONS.MEETINGS_DELETE,
      tenantId,
    }),
    entities.then(({ decisions }) => getMeetingApprovalWorkspaceData({
      tenantId,
      meetingId: dbMeeting.id,
      protocolApproverPersonIds: dbMeeting.protocolApproverPersonIds,
      decisionApproverIdsByDecisionId: Object.fromEntries(
        decisions.map((d) => [d.id, d.approverPersonIds]),
      ),
    })),
    timed("form", taskContext.then(ctx => ctx
      ? loadContextualTaskCreateView(ctx, TaskContextType.MEETING, dbMeeting.id,
          taskPanelLocale, taskPanelTimeZone, { meetingInline: true })
      : null)),
    timed("openTasks", Promise.all([entities, taskContext]).then(([{ actions }, taskCtx]) =>
      loadMeetingPendenzenSnapshot({
        timeZone: taskPanelTimeZone,
        meeting: {
          id: dbMeeting.id,
          title: dbMeeting.title,
          slug: dbMeeting.slug,
          meetingDate: dbMeeting.meetingDate,
        },
        taskCtx,
        actions,
      }))),
    timed("agenda", Promise.all([entities, taskContext]).then(([{ agendaItems, decisions }, taskCtx]) => {
      const ids = agendaItems.map(item => item.id);
      return taskCtx && actor.tenantId && ids.length
        ? listAgendaLinkedTaskSummaries(actor.tenantId, dbMeeting.id, ids, taskCtx, {
            tenantId, meetingId: dbMeeting.id, decisions,
          })
        : [];
    })),
    entities.then(({ actions, agendaItems, decisions }) =>
      loadMeetingActionOriginMap(actor, dbMeeting, actions, agendaItems, decisions)),
  ]);

  mark("ready");
  if (start !== null) {
    // Correlate via the platform log envelope. Never log a slug, user or tenant.
    console.info("[SCE-MEETING-READY]", JSON.stringify({
      at: Date.now(), elapsed: phases.ready, startup: dashboardStartup(),
    }));
  }
  const meetingTaskCreate =
    meetingTaskCreateView?.canCreate
      ? {
          presentation: meetingTaskCreateView.presentation,
          orgUnitOptions: meetingTaskCreateView.orgUnitOptions,
          timeZone: meetingTaskCreateView.timeZone,
          tenantWideVisibility: meetingTaskCreateView.tenantWideVisibility,
        }
      : null;
  const initialPendenzenOpenCount = pendenzenSnapshot.openCount;
  const initialPendenzenOverdueCount = pendenzenSnapshot.overdueCount;
  const agendaLinkedTaskCounts = Object.fromEntries(countAgendaLinkedTasksByAgendaId(linkedTasks));
  const initialAgendaLinkedTasks = serializeAgendaLinkedTaskSummaries(linkedTasks);

  return {
    sessionUserId: session.user.id, tenantId, tenant, slug, dbMeeting, subEntities,
    pageTitle, fmtCfg, canManage, actorPersonId, approvalWorkspaceData, canDelete,
    initialPendenzenOpenCount, initialPendenzenOverdueCount, taskPanelLocale,
    meetingTaskCreateView, meetingTaskCreate, agendaLinkedTaskCounts, initialAgendaLinkedTasks,
    meetingActionOrigins, timing: start === null ? null : { phases, startup: dashboardStartup() },
  };
}

export default async function MeetingDetailPage(props: MeetingDetailPageProps) {
  const {
    sessionUserId, tenantId, tenant, slug, dbMeeting, subEntities,
    pageTitle, fmtCfg, canManage, actorPersonId, approvalWorkspaceData, canDelete,
    initialPendenzenOpenCount, initialPendenzenOverdueCount, taskPanelLocale,
    meetingTaskCreateView, meetingTaskCreate, agendaLinkedTaskCounts, initialAgendaLinkedTasks,
    meetingActionOrigins, timing,
  } = await loadMeetingDetail(props);
  const detailPage = (
    <DetailPagePattern
      className="meeting-detail-outer-chrome [&_[data-meeting-workspace-detail-header]_h1]:sr-only"
      title={pageTitle}
      breadcrumbs={[
        { label: "Vereinsleitung", href: "/vereinsleitung" },
        { label: "Sitzungen", href: "/vereinsleitung/meetings" },
        { label: pageTitle },
      ]}
    >
      <VereinsleitungMeetingDetail
        dbMeeting={dbMeeting}
        subEntities={subEntities}
        meetingSlug={slug}
        meetingTitle={pageTitle}
        fmtCfg={fmtCfg}
        canManage={canManage}
        actorPersonId={actorPersonId}
        approvalWorkspaceData={approvalWorkspaceData}
        canDelete={canDelete}
        initialPendenzenOpenCount={initialPendenzenOpenCount}
        initialPendenzenOverdueCount={initialPendenzenOverdueCount}
        timerScope={
          canManage && sessionUserId
            ? {
                meetingId: dbMeeting.id,
                tenantId,
                userId: sessionUserId,
              }
            : null
        }
        relatedTasksPanel={meetingTaskCreateView?.canCreate ? {
          contextType: TaskContextType.MEETING,
          contextId: dbMeeting.id,
          locale: taskPanelLocale,
          actionableCount: initialPendenzenOpenCount,
          tasks: [],
          hasMore: false,
          canCreate: true,
          createDialogProps: meetingTaskCreateView,
          pendenzenEmbed: true,
        } satisfies ContextRelatedTasksPanelProps : null}
        meetingTaskCreate={meetingTaskCreate}
        initialAgendaLinkedTaskCounts={agendaLinkedTaskCounts}
        initialAgendaLinkedTasks={initialAgendaLinkedTasks}
        meetingActionOrigins={meetingActionOrigins}
        clubName={tenant?.name ?? ""}
        clubLogoUrl={tenant?.logoUrl ?? null}
      />
    </DetailPagePattern>
  );

  return (
    <PageShell fullWidth>
      <MeetingWorkspaceDirtyShell>
        <div
          data-meeting-detail-outer-chrome
          data-sce-meeting-ms={timing ? JSON.stringify(timing.phases) : undefined}
          data-sce-startup-ms={timing?.startup}
        >{detailPage}</div>
      </MeetingWorkspaceDirtyShell>
    </PageShell>
  );
}
