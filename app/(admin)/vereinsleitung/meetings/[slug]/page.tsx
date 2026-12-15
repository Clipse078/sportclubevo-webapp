import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { notFound, redirect } from "next/navigation";
import { getMeetingBySlug, getMeetingSubEntities } from "@/lib/meetings/queries";
import { getMeetingApprovalWorkspaceData } from "@/lib/meetings/meeting-approval-workspace-data";
import { resolvePersonIdForUser } from "@/lib/meetings/meeting-person-payload";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import VereinsleitungMeetingDetail from "@/components/admin/vereinsleitung/VereinsleitungMeetingDetail";
import ContextRelatedTasksPanel from "@/components/admin/aufgaben/contextual/ContextRelatedTasksPanel";
import { MeetingWorkspaceDirtyShell } from "@/components/admin/meetings/workspace/MeetingWorkspaceDirtyShell";
import { getTaskServiceContext } from "@/lib/tasks/server-context";
import { loadContextualTaskCreateView } from "@/lib/tasks/load-contextual-task-create-view";
import { TaskContextType } from "@prisma/client";
import { loadMeetingPendenzenSnapshot } from "@/lib/meetings/load-meeting-pendenzen";
import { countAgendaLinkedTasksByAgendaId } from "@/lib/meetings/agenda-linked-task-state";
import { listAgendaLinkedTaskSummaries } from "@/lib/meetings/meeting-traktandum-tasks";
import { serializeAgendaLinkedTaskSummaries } from "@/lib/meetings/agenda-linked-tasks-serialization";
import { loadMeetingActionOriginMap } from "@/lib/meetings/meeting-outcome-origin";
import { PageShell } from "@/components/ui/page";
import { DetailPagePattern } from "@/components/ui/patterns";
import { getActiveTenant, requireActiveTenantId } from "@/lib/tenants/active-tenant";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";

type MeetingDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function MeetingDetailPage({ params }: MeetingDetailPageProps) {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const { slug } = await params;
  const tenantId = await requireActiveTenantId();
  const actor = await getActorContext(session.user, tenantId);

  // 404-masking: null if actor cannot see this meeting
  const dbMeeting = await getMeetingBySlug(slug, actor);
  if (!dbMeeting) notFound();

  // Do not start dependent reads until the tenant and meeting visibility checks pass.
  const [subEntities, actorPersonId, canDelete, tenant, taskCtx] = await Promise.all([
    getMeetingSubEntities(dbMeeting.id, actor.tenantId),
    actor.tenantId && session.user.id ? resolvePersonIdForUser(actor.tenantId, session.user.id) : null,
    createEffectivePermissionResolver(prisma).hasTenantDeletionAuthority({
      userId: session.user.id,
      permission: PERMISSIONS.MEETINGS_DELETE,
      tenantId,
    }),
    getActiveTenant(),
    actor.permissionKeys.includes(PERMISSIONS.TASKS_VIEW) ? getTaskServiceContext() : null,
  ]);
  const pageTitle = dbMeeting.title;
  const canManage = actor.permissionKeys.includes(PERMISSIONS.MEETINGS_MANAGE);
  const fmtCfg: TenantFormatConfig = {
    locale: tenant?.locale ?? "de-CH",
    timezone: tenant?.timezone ?? "Europe/Zurich",
  };
  const taskPanelLocale = fmtCfg.locale ?? "de-CH";
  const taskPanelTimeZone = fmtCfg.timezone ?? "Europe/Zurich";

  const agendaItemIds = subEntities.agendaItems.map(item => item.id);
  const [approvalWorkspaceData, meetingTaskCreateView, pendenzenSnapshot, linkedTasks, meetingActionOrigins] =
    await Promise.all([
      getMeetingApprovalWorkspaceData({
        tenantId,
        meetingId: dbMeeting.id,
        protocolApproverPersonIds: dbMeeting.protocolApproverPersonIds,
        decisionApproverIdsByDecisionId: Object.fromEntries(
          subEntities.decisions.map((d) => [d.id, d.approverPersonIds]),
        ),
      }),
      taskCtx
        ? loadContextualTaskCreateView(
            taskCtx,
            TaskContextType.MEETING,
            dbMeeting.id,
            taskPanelLocale,
            taskPanelTimeZone,
          )
        : null,
      loadMeetingPendenzenSnapshot({
        meeting: {
          id: dbMeeting.id,
          title: dbMeeting.title,
          slug: dbMeeting.slug,
          meetingDate: dbMeeting.meetingDate,
        },
        taskCtx,
      }),
      taskCtx && actor.tenantId && agendaItemIds.length
        ? listAgendaLinkedTaskSummaries(actor.tenantId, dbMeeting.id, agendaItemIds, taskCtx)
        : [],
      loadMeetingActionOriginMap(actor, dbMeeting, subEntities.actions, subEntities.agendaItems, subEntities.decisions),
    ]);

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

  const detailPage = (
    <DetailPagePattern
      className="meeting-detail-outer-chrome [&_[data-meeting-workspace-detail-header]_h1]:sr-only"
      eyebrow="Vereinsleitung"
      title={pageTitle}
      breadcrumbs={[
        { label: "Vereinsleitung", href: "/vereinsleitung" },
        { label: "Sitzungen", href: "/vereinsleitung/meetings" },
        { label: pageTitle },
      ]}
      headerActions={
        <div className="flex items-center gap-2">
          <Link
            href="/vereinsleitung/meetings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-transparent px-3.5 py-2 text-sm font-medium text-[var(--muted)] transition hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
            data-testid="meeting-workspace-back-to-list"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Zurück zu Sitzungen
          </Link>
        </div>
      }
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
          canManage && session.user?.id
            ? {
                meetingId: dbMeeting.id,
                tenantId,
                userId: session.user.id,
              }
            : null
        }
        relatedTasksPanel={taskCtx ? (
          <ContextRelatedTasksPanel
            contextType="MEETING"
            contextId={dbMeeting.id}
            locale={taskPanelLocale}
            timeZone={taskPanelTimeZone}
            pendenzenEmbed
          />
        ) : null}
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
        <div data-meeting-detail-outer-chrome>{detailPage}</div>
      </MeetingWorkspaceDirtyShell>
    </PageShell>
  );
}
