"use client";

import { PersonAvatar } from "@/components/shared/PersonAvatar";


import { useCallback, useMemo, useState } from "react";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import { MeetingWorkspaceDirtyStateSync } from "@/components/admin/meetings/workspace/MeetingWorkspaceDirtyShell";
import SceClubDevelopmentSectionShell from "@/components/admin/club-development/SceClubDevelopmentSectionShell";
import { CD_MEETINGS_WORKSPACE_COPY } from "@/lib/club-development/product-copy";
import MeetingWorkspaceHeader from "@/components/admin/meetings/workspace/MeetingWorkspaceHeader";
import MeetingWorkspaceStatusBar from "@/components/admin/meetings/workspace/MeetingWorkspaceStatusBar";
import MeetingWorkspaceSectionNav from "@/components/admin/meetings/workspace/MeetingWorkspaceSectionNav";
import MeetingWorkspaceCollapsibleSection from "@/components/admin/meetings/workspace/MeetingWorkspaceCollapsibleSection";
import { shouldOfferGuidedSitzungsmodusSummary } from "@/lib/meetings/sitzungsmodus/meeting-guided-summary-action";
import type { MeetingApprovalWorkspaceData } from "@/lib/meetings/meeting-approval-workspace-data";
import { canEditMeetingDocumentation } from "@/lib/meetings/meeting-workspace-lock";
import {
  MeetingAgendaSection,
  MeetingDecisionsSection,
  MeetingParticipantsSection,
} from "@/components/admin/meetings/workspace/MeetingWorkspaceSections";
import dynamic from "next/dynamic";


import type { PendenzListItem } from "@/lib/meetings/meeting-pendenzen";
import { countOpenPendenzen, countOverduePendenzen, mergeMeetingPendenzen } from "@/lib/meetings/meeting-pendenzen";
import { MEETING_ACTION_STATUS_LABEL } from "@/lib/meetings/meeting-protocol-labels";
import {
  formatMeetingWorkspaceTabLabel,
  MEETING_WORKSPACE_SECTION_ORDER,
} from "@/lib/nav/meeting-workspace-tab-config";
import { LEGACY_MEETING_SECTION_HASH_TO_TAB } from "@/lib/meetings/meeting-workspace-section-url";
import type { MeetingWorkspaceTabId } from "@/lib/nav/meeting-workspace-tab-config";
import { formatMeetingParticipantsCollapsedPreview } from "@/lib/meetings/meeting-participant-preview";
import { countDecisionsAwaitingReview } from "@/lib/meetings/meeting-workspace-status-summary";
import type { MeetingLiveData, MeetingSubEntities } from "@/lib/meetings/queries";
import type { MeetingTaskPanelProps } from "@/components/admin/meetings/workspace/MeetingPendenzenPanel";
import { buildCanonicalAgendaDisplayOrderMap } from "@/lib/meetings/agenda-display-order";
import type { MeetingAgendaTimerScope } from "@/lib/meetings/sitzungsmodus/meeting-agenda-timer-types";
import { MeetingAgendaTimerProvider } from "@/components/admin/meetings/workspace/MeetingAgendaTimerProvider";
import { MeetingSitzungsmodusStickyTimer } from "@/components/admin/meetings/workspace/MeetingSitzungsmodusStickyTimer";
import { MeetingGuidedSitzungsmodusController } from "@/components/admin/meetings/workspace/MeetingGuidedSitzungsmodusController";
import { MeetingSitzungsmodusFocusChrome } from "@/components/admin/meetings/workspace/MeetingSitzungsmodusFocusChrome";
import { MeetingWorkspaceSitzungsmodusShell } from "@/components/admin/meetings/workspace/MeetingWorkspaceSitzungsmodusShell";
import { meetingWorkspaceApi } from "@/lib/meetings/meeting-workspace-mutations";
import type { MeetingTraktandumTaskCreateBaseProps } from "@/components/admin/meetings/workspace/MeetingTraktandumAufgabeCreate";
import {
  hydrateAgendaLinkedTaskSummaries,
  type SerializedAgendaLinkedTaskSummary,
} from "@/lib/meetings/agenda-linked-tasks-serialization";
import type { AgendaLinkedTaskSummary } from "@/lib/meetings/agenda-item-ergebnisse";
import {
  countAgendaLinkedTasksByAgendaId,
  mergeAgendaLinkedTaskSummaries,
  reconcileAgendaLinkedTasksWithServer,
} from "@/lib/meetings/agenda-linked-task-state";
import type { MeetingOutcomeOrigin } from "@/lib/meetings/meeting-outcome-origin-types";

const MeetingWorkspaceDetailsSection = dynamic(() => import("./MeetingWorkspaceDetailsSection"), {
  loading: () => <p role="status" className="py-3 text-sm">Sitzungsdetails werden geladen …</p>,
});

const MeetingPendenzenPanel = dynamic(() => import("./MeetingPendenzenPanel"), {
  loading: () => <p role="status" className="py-3 text-sm">Pendenzen werden geladen …</p>,
});

const LEGACY_SECTION_INLINE_CONTROL: Record<string, string> = {
  "meeting-section-teilnehmer": "meeting-participants-add-toggle",
  "meeting-section-beschlüsse": "meeting-decision-create-toggle",
  "meeting-section-beschluesse": "meeting-decision-create-toggle",
  "meeting-section-pendenzen": "meeting-action-create-toggle",
  "meeting-section-massnahmen": "meeting-action-create-toggle",
};

type MeetingWorkspaceProps = {
  title: string;
  meeting: MeetingLiveData;
  slug: string;
  canManage: boolean;
  actorPersonId: string | null;
  approvalWorkspaceData: MeetingApprovalWorkspaceData;
  initialSubEntities: MeetingSubEntities;
  fmtCfg: TenantFormatConfig;
  relatedTasksPanel?: MeetingTaskPanelProps | null;
  initialPendenzenOpenCount?: number;
  initialPendenzenOverdueCount?: number;
  canDelete?: boolean;
  timerScope?: MeetingAgendaTimerScope | null;
  meetingTaskCreate?: MeetingTraktandumTaskCreateBaseProps | null;
  initialAgendaLinkedTaskCounts?: Record<string, number>;
  initialAgendaLinkedTasks?: SerializedAgendaLinkedTaskSummary[];
  meetingActionOrigins?: Record<string, MeetingOutcomeOrigin>;
  clubName?: string;
  clubLogoUrl?: string | null;
};

export default function MeetingWorkspace({
  title,
  meeting,
  slug,
  canManage,
  actorPersonId,
  approvalWorkspaceData,
  initialSubEntities,
  fmtCfg,
  relatedTasksPanel,
  canDelete = false,
  timerScope = null,
  meetingTaskCreate = null,
  initialAgendaLinkedTasks = [],
  meetingActionOrigins = {},
  clubName = "",
  clubLogoUrl = null,
}: MeetingWorkspaceProps) {
  const [createdTasks, setCreatedTasks] = useState<AgendaLinkedTaskSummary[]>([]);
  const agendaLinkedTasks = useMemo(
    () => reconcileAgendaLinkedTasksWithServer(
      createdTasks, hydrateAgendaLinkedTaskSummaries(initialAgendaLinkedTasks),
    ),
    [createdTasks, initialAgendaLinkedTasks],
  );

  const agendaLinkedTaskCountMap = useMemo(
    () => countAgendaLinkedTasksByAgendaId(agendaLinkedTasks),
    [agendaLinkedTasks],
  );

  const [pendenzenRefresh, setPendenzenRefresh] = useState(0);
  const handleTraktandumAufgabeCreated = useCallback((summary: AgendaLinkedTaskSummary) => {
    setCreatedTasks((prev) => mergeAgendaLinkedTaskSummaries(prev, [summary]));
    setPendenzenRefresh((n) => n + 1);
  }, []);
  const [agendaItems, setAgendaItems] = useState(initialSubEntities.agendaItems);
  const agendaDisplayOrder = useMemo(
    () => buildCanonicalAgendaDisplayOrderMap(agendaItems),
    [agendaItems],
  );
  const [participants, setParticipants] = useState(initialSubEntities.participants);
  const [decisions, setDecisions] = useState(initialSubEntities.decisions);
  const [actions, setActions] = useState(initialSubEntities.actions);
  const [isDirty, setIsDirty] = useState(false);
  const [pendenzenTaskRows, setPendenzenTaskRows] = useState<PendenzListItem[]>([]);

  const applyPendenzenSnapshot = useCallback(
    (data: {
      openCount: number;
      overdueCount: number;
      items: Array<{
        sourceKind: PendenzListItem["sourceKind"];
        sourceId: string;
        title: string;
        description: string | null;
        deadline: string | null;
        status: PendenzListItem["status"];
        statusLabel: string;
        ownerLabel: string | null;
        contextReference: string | null;
        meetingDate: string;
      }>;
    }) => {
      setPendenzenTaskRows(
        data.items
          .filter((i) => i.sourceKind === "AUFGABE")
          .map((i) => ({
            dedupeKey: `aufgabe:${i.sourceId}`,
            sourceKind: "AUFGABE" as const,
            sourceId: i.sourceId,
            title: i.title,
            description: i.description,
            expectedOutcome: null,
            ownerLabel: i.ownerLabel,
            deadline: i.deadline ? new Date(i.deadline) : null,
            status: i.status,
            statusLabel: i.statusLabel,
            isOverdue: false,
            isTerminal: false,
            meetingId: meeting.id,
            meetingTitle: meeting.title,
            meetingSlug: slug,
            meetingDate: meeting.meetingDate,
            contextReference: i.contextReference,
          })),
      );
    },
    [meeting.id, meeting.meetingDate, meeting.title, slug],
  );

  const documentationEditable = canEditMeetingDocumentation({
    status: meeting.status,
    reviewStage: meeting.reviewStage,
    protocolApprovalRequired: meeting.protocolApprovalRequired,
  });
  const [openedAt] = useState(() => Date.now());
  const effectiveCanManage = canManage && documentationEditable;

  const navigateToSection = useCallback((sectionId: string) => {
    const tab: MeetingWorkspaceTabId | undefined =
      LEGACY_MEETING_SECTION_HASH_TO_TAB[sectionId] ??
      (sectionId.startsWith("meeting-workspace-section-")
        ? (sectionId.replace("meeting-workspace-section-", "") as MeetingWorkspaceTabId)
        : undefined);
    if (tab) {
      window.dispatchEvent(
        new CustomEvent("meeting-workspace-navigate-tab", {
          detail: {
            tab,
            openControlTestId: LEGACY_SECTION_INLINE_CONTROL[sectionId],
          },
        }),
      );
    }
  }, []);

  const pendingDecisionApprovals = countDecisionsAwaitingReview(decisions);

  const mergedPendenzenForBadge = useMemo(
    () =>
      mergeMeetingPendenzen({
        meeting: {
          id: meeting.id,
          title: meeting.title,
          slug,
          meetingDate: meeting.meetingDate,
        },
        actions: actions.map((a) => ({
          id: a.id,
          title: a.title,
          description: a.description,
          expectedOutcome: a.expectedOutcome,
          owner: a.owner,
          dueDate: a.dueDate,
          status: a.status,
          statusLabel: MEETING_ACTION_STATUS_LABEL[a.status],
        })),
        tasks: pendenzenTaskRows.map((row) => ({
          id: row.sourceId,
          title: row.title,
          description: row.description,
          dueAt: row.deadline,
          status: row.status as import("@prisma/client").TaskStatus,
          statusLabel: row.statusLabel,
          assigneeLabels: row.ownerLabel ? row.ownerLabel.split(", ") : [],
          contextReference: row.contextReference,
        })),
      }),
    [actions, meeting, pendenzenTaskRows, slug],
  );

  const displayPendenzenOpenCount = countOpenPendenzen(mergedPendenzenForBadge);
  const displayPendenzenOverdueCount = countOverduePendenzen(mergedPendenzenForBadge);

  const sectionCounts = useMemo(
    () => ({
      traktanden: agendaItems.length,
      beschluesse: decisions.length,
      pendenzenOpen: displayPendenzenOpenCount,
      teilnehmer: participants.length,
    }),
    [
      agendaItems.length,
      decisions.length,
      displayPendenzenOpenCount,
      participants.length,
    ],
  );

  const sectionLabels = useMemo(() => {
    return Object.fromEntries(
      MEETING_WORKSPACE_SECTION_ORDER.map((key) => [
        key,
        formatMeetingWorkspaceTabLabel(key, sectionCounts),
      ]),
    ) as Record<MeetingWorkspaceTabId, string>;
  }, [sectionCounts]);

  const teilnehmerCollapsedPreview = useMemo(
    () => formatMeetingParticipantsCollapsedPreview(participants.map((p) => p.name)),
    [participants],
  );

  const workspaceBody = (
    <div className="space-y-4" data-testid="meeting-workspace" data-meeting-workspace>
        <SceClubDevelopmentSectionShell title={CD_MEETINGS_WORKSPACE_COPY.summarySectionTitle} visuallyHideTitle testId="meeting-workspace-summary"
          bodyClassName="bg-gradient-to-br from-[var(--surface-2)] via-white to-white p-4 sm:px-5 sm:py-4">
          <MeetingWorkspaceHeader
            title={title}
            meeting={meeting}
            slug={slug}
            canManage={effectiveCanManage}
            fmtCfg={fmtCfg}
            agendaCount={agendaItems.length}
            participantCount={participants.length}
            decisionCount={decisions.length}
            actionCount={actions.length}
            pendingDecisionApprovals={pendingDecisionApprovals}
            hasInvitedParticipants={participants.some((p) => p.status === "INVITED")}
            onNavigateToSection={navigateToSection}
            hasTimerScope={Boolean(timerScope)}
          >
            <MeetingWorkspaceStatusBar
              meeting={meeting}
              canManage={canManage}
              canDelete={canDelete}
              participants={participants}
              agendaItems={agendaItems}
              decisions={decisions}
              actions={actions}
              slug={slug}
              openPendenzenCount={displayPendenzenOpenCount}
              overduePendenzenCount={displayPendenzenOverdueCount}
            />
          </MeetingWorkspaceHeader>
        </SceClubDevelopmentSectionShell>

        <MeetingWorkspaceSectionNav counts={sectionCounts}>
          <MeetingWorkspaceCollapsibleSection
            sectionId="teilnehmer"
            lazy
            title={sectionLabels.teilnehmer}
            collapsedPreview={teilnehmerCollapsedPreview && (
              <span className="flex min-w-0 items-center gap-2">
                <span className="flex shrink-0 -space-x-1">
                  {participants.slice(0, 4).map(p => (
                    <span key={p.id} className="rounded-full ring-2 ring-[var(--surface)]">
                      <PersonAvatar name={p.name} imageUrl={p.imageUrl} size={24} />
                    </span>
                  ))}
                </span>
                <span className="min-w-0 truncate">{teilnehmerCollapsedPreview}</span>
              </span>
            )}
          >
            <MeetingParticipantsSection
              meetingDate={meeting.meetingDate}
              timeZone={fmtCfg.timezone ?? undefined}
              meetingId={meeting.id}
              canManage={effectiveCanManage}
              allowInvitations={meeting.status === "PLANNED" && new Date(meeting.meetingDate).getTime() > openedAt}
              items={participants}
              onItemsChange={setParticipants}
              onDirtyChange={setIsDirty}
            />
          </MeetingWorkspaceCollapsibleSection>

          <MeetingWorkspaceCollapsibleSection
            sectionId="traktanden"
            title={sectionLabels.traktanden}
          >
            <MeetingAgendaSection
              hasHeaderStart={shouldOfferGuidedSitzungsmodusSummary({
                canManage: effectiveCanManage,
                hasTimerScope: Boolean(timerScope),
                agendaCount: agendaItems.length,
                status: meeting.status ?? "PLANNED",
              })}
              meetingId={meeting.id}
              meetingSlug={slug}
              meetingTitle={meeting.title}
              meetingPlannedDurationMin={meeting.plannedDurationMin}
              canManage={effectiveCanManage}
              items={agendaItems}
              decisions={decisions}
              actions={actions}
              onItemsChange={setAgendaItems}
              onDecisionsChange={setDecisions}
              onActionsChange={setActions}
              onDirtyChange={setIsDirty}
              meetingTaskCreate={meetingTaskCreate}
              agendaLinkedTaskCountMap={agendaLinkedTaskCountMap}
              agendaLinkedTasks={agendaLinkedTasks}
              onTasksChanged={handleTraktandumAufgabeCreated}
            />
          </MeetingWorkspaceCollapsibleSection>

          <MeetingWorkspaceCollapsibleSection
            sectionId="beschluesse"
            lazy
            title={sectionLabels.beschluesse}
          >
            <MeetingDecisionsSection
              meetingId={meeting.id}
              meetingSlug={slug}
              meetingTitle={meeting.title}
              meetingStatus={meeting.status}
              canManage={canManage}
              documentationEditable={effectiveCanManage}
              actorPersonId={actorPersonId}
              approvalWorkspaceData={approvalWorkspaceData}
              agendaItems={agendaItems}
              items={decisions}
              onItemsChange={setDecisions}
            />
          </MeetingWorkspaceCollapsibleSection>

          <MeetingWorkspaceCollapsibleSection
            sectionId="pendenzen"
            title={sectionLabels.pendenzen}
            lazy
          >
            <MeetingPendenzenPanel
              meetingId={meeting.id}
              meetingTitle={meeting.title}
              meetingSlug={slug}
              meetingDate={meeting.meetingDate}
              canManage={effectiveCanManage}
              actions={actions}
              actionOrigins={meetingActionOrigins}
              onActionsChange={(next) => {
                setActions(next);
                setPendenzenRefresh((n) => n + 1);
              }}
              relatedTasksCreateSlot={relatedTasksPanel}
              refreshToken={pendenzenRefresh}
              onSnapshot={(snapshot) => {
                applyPendenzenSnapshot({
                  openCount: snapshot.openCount,
                  overdueCount: snapshot.overdueCount,
                  items: snapshot.items.map((i) => ({
                    sourceKind: i.sourceKind,
                    sourceId: i.sourceId,
                    title: i.title,
                    description: i.description,
                    deadline: i.deadline?.toISOString() ?? null,
                    status: i.status,
                    statusLabel: i.statusLabel,
                    ownerLabel: i.ownerLabel,
                    contextReference: i.contextReference,
                    meetingDate: i.meetingDate.toISOString(),
                  })),
                });
              }}
            />
          </MeetingWorkspaceCollapsibleSection>

          <MeetingWorkspaceCollapsibleSection sectionId="details" title={sectionLabels.details} lazy>
            <MeetingWorkspaceDetailsSection
              meeting={meeting}
              slug={slug}
              canManage={canManage}
              actorPersonId={actorPersonId}
              approvalWorkspaceData={approvalWorkspaceData}
              fmtCfg={fmtCfg}
            />
          </MeetingWorkspaceCollapsibleSection>
        </MeetingWorkspaceSectionNav>
    </div>
  );

  const sitzungsmodusFocusProps = useMemo(
    () => ({
      clubName,
      clubLogoUrl,
      meeting,
      meetingSlug: slug,
      meetingTitle: meeting.title,
      fmtCfg,
      participantCount: participants.length,
      agendaItems,
      decisions,
      actions,
      agendaLinkedTasks,
      agendaDisplayOrder,
      onDecisionCreated: async () => {
        const res = await fetch(`/api/meetings/${meeting.id}/decisions`);
        const data = await res.json();
        if (res.ok && Array.isArray(data.decisions)) setDecisions(data.decisions);
      },
      onActionCreated: async () => {
        const res = await fetch(`/api/meetings/${meeting.id}/actions`);
        const data = await res.json();
        if (res.ok && Array.isArray(data.actions)) setActions(data.actions);
      },
      onAgendaNotesUpdated: (agendaItemId: string, notes: string) => {
        setAgendaItems((items) => items.map((row) => (row.id === agendaItemId ? { ...row, notes } : row)));
      },
      onMarkAgendaDiscussed: async (agendaItemId: string) => {
        await meetingWorkspaceApi.agenda.update(meeting.id, agendaItemId, { status: "DISCUSSED" });
        setAgendaItems((items) =>
          items.map((row) => (row.id === agendaItemId ? { ...row, status: "DISCUSSED" } : row)),
        );
      },
      meetingTaskCreate,
      onTaskCreated: handleTraktandumAufgabeCreated,
    }),
    [
      actions,
      agendaDisplayOrder,
      agendaItems,
      agendaLinkedTasks,
      clubName,
      clubLogoUrl,
      decisions,
      fmtCfg,
      handleTraktandumAufgabeCreated,
      meeting,
      meetingTaskCreate,
      participants.length,
      slug,
    ],
  );

  return (
    <>
      <MeetingWorkspaceDirtyStateSync isDirty={isDirty} />
      {timerScope && canManage ? (
        <MeetingAgendaTimerProvider
          scope={timerScope}
          canManage={canManage}
          agendaItems={agendaItems}
          displayOrder={agendaDisplayOrder}
        >
          <MeetingSitzungsmodusFocusChrome />
          <MeetingGuidedSitzungsmodusController />
          <MeetingSitzungsmodusStickyTimer />
          <MeetingWorkspaceSitzungsmodusShell
            canManage={effectiveCanManage}
            focusProps={sitzungsmodusFocusProps}
          >
            {workspaceBody}
          </MeetingWorkspaceSitzungsmodusShell>
        </MeetingAgendaTimerProvider>
      ) : (
        workspaceBody
      )}
    </>
  );
}