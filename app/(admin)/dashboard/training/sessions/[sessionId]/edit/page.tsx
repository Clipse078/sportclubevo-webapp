import { trainingSource, trainingSuggestions } from "@/lib/training/training-availability";
import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { hasPermission } from "@/lib/permissions/has-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getTrainingSession } from "@/lib/training/session-generation-service";
import { TrainingSessionNotFoundError } from "@/lib/training/errors";
import { listAllocationsByTrainingSeries } from "@/lib/training/training-allocation-service";
import { listAllocationsByTrainingSession } from "@/lib/training/session-allocation-service";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { FormPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import { buildPlanningActivitiesBreadcrumbs } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import TrainingSessionEditForm from "@/components/admin/training/TrainingSessionEditForm";
import TrainingSessionEditHeader from "@/components/admin/training/TrainingSessionEditHeader";
import { ParticipationRequestConfigEditor } from "@/components/admin/participation/ParticipationRequestConfigEditor";
import { TrainingSessionAllocationEditor } from "@/components/admin/training/TrainingSessionAllocationEditor";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";
import { buildTrainingSeriesEditHref } from "@/lib/training/series-cockpit";
import { buildTrainingSessionWochenplanerHref } from "@/lib/training/wochenplaner-deep-links";
import {
  formatTrainingSessionEditSeriesStandardLine,
  pickTrainingSessionEditPresentation,
} from "@/lib/training/training-session-edit-presentation";
import PlanningEditorShell from "@/components/admin/shared/planning-editor/PlanningEditorShell";
import PlanningEditorSection from "@/components/admin/shared/planning-editor/PlanningEditorSection";
import PlanningEditorSectionHeading from "@/components/admin/shared/planning-editor/PlanningEditorSectionHeading";
import TrainingSessionActivityTabShell from "@/components/admin/training/TrainingSessionActivityTabShell";
import { getTranslations } from "next-intl/server";
import { getTrainingSessionParticipantRoster } from "@/lib/training/training-session-participants";
import { TrainingSessionParticipantsPanel } from "@/components/admin/training/TrainingSessionParticipantsPanel";
import ContextRelatedTasksPanel from "@/components/admin/aufgaben/contextual/ContextRelatedTasksPanel";
import PlanningEditorWorkSection from "@/components/admin/shared/planning-editor/PlanningEditorWorkSection";
import PlanningEditorCollaborationSection from "@/components/admin/shared/planning-editor/PlanningEditorCollaborationSection";
import PlanningEditorZeitstandardLink from "@/components/admin/shared/planning-editor/PlanningEditorZeitstandardLink";
import PlanningPublicationPanel from "@/components/admin/shared/planning-editor/PlanningPublicationPanel";
import TrainingRecordPublicationSection from "@/components/admin/training/record/TrainingRecordPublicationSection";
import { SceFeatureCard } from "@/components/sce/workspace/SceFeatureCard";
import { getSceActivitySemanticIcon } from "@/lib/sce/workspace/sce-activity-semantic-icons";
import ContextRelatedRequirementsPanel from "@/components/admin/aufgaben/contextual/ContextRelatedRequirementsPanel";
import { getTranslations as getPlanningTranslations } from "next-intl/server";
import { hasPermission as checkPermission } from "@/lib/permissions/has-permission";
import { prisma } from "@/lib/db/prisma";
import { resolveSeriesAllocationDisplay } from "@/lib/training/series-cockpit";
import { resolvePlayerReleaseAccess } from "@/lib/match-squad/player-release-auth";

type Props = { params: Promise<{ sessionId: string }> };

function formatWallTime(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: timezone,
  }).format(new Date(iso));
}

export default async function TrainingSessionEditPage({ params }: Props) {
  const session = await requireAnyPermission([
    PERMISSIONS.TRAININGS_VIEW,
    PERMISSIONS.TRAININGS_MANAGE,
  ]);

  const tenantContext = await getActiveTenant();
  if (!tenantContext) notFound();

  const canManage = hasPermission(session, PERMISSIONS.TRAININGS_MANAGE);
  const canManageOperationalAllocations =
    canManage || hasPermission(session, PERMISSIONS.PLANNING_ALLOCATIONS_MANAGE);
  const canManageFacilities = checkPermission(session, PERMISSIONS.FACILITIES_MANAGE);
  const tPlanning = await getPlanningTranslations("PlanningEditor.operational");
  const { sessionId } = await params;

  let trainingSession: Awaited<ReturnType<typeof getTrainingSession>>;
  try {
    trainingSession = await getTrainingSession(tenantContext.id, sessionId);
  } catch (err) {
    if (err instanceof TrainingSessionNotFoundError) notFound();
    throw err;
  }

  if (trainingSession.status !== "SCHEDULED") notFound();

  const locale = tenantContext.locale ?? "de-CH";
  const timezone = tenantContext.timezone ?? "Europe/Zurich";
  const t = await getTranslations("TrainingCenter.sessionEdit");

  const effectiveStartTime = formatWallTime(trainingSession.startAt, trainingSession.timezone);
  const effectiveEndTime = formatWallTime(trainingSession.endAt, trainingSession.timezone);
  const originalStartTime = formatWallTime(trainingSession.originalStartAt, trainingSession.timezone);
  const originalEndTime = formatWallTime(trainingSession.originalEndAt, trainingSession.timezone);

  const { pageTitle, scheduleContext } = pickTrainingSessionEditPresentation({
    teamName: trainingSession.teamName,
    trainingSeriesTitle: trainingSession.trainingSeriesTitle,
    date: trainingSession.date,
    timezone: trainingSession.timezone,
    locale,
    startTime: effectiveStartTime,
    endTime: effectiveEndTime,
  });

  const seriesStandardLine = formatTrainingSessionEditSeriesStandardLine({
    originalDate: trainingSession.originalDate,
    originalStartTime,
    originalEndTime,
    locale,
    timezone: trainingSession.timezone,
  });

  const canEditTeamPublication = checkPermission(session, PERMISSIONS.TEAMS_MANAGE);

  // Start release checks as soon as the scoped team resolves, independently of the planner.
  const publication = prisma.teamSeason.findFirst({
    where: { id: trainingSession.teamSeasonId, team: { tenantId: tenantContext.id } },
    select: { teamId: true, trainingWebsiteVisible: true, infoboardVisible: true },
  }).then(async (team) => {
    const access = team && session.user?.id
      ? await resolvePlayerReleaseAccess({
          userId: session.user.id,
          tenantId: tenantContext.id,
          tenantKey: tenantContext.key,
          teamId: team.teamId,
          teamSeasonId: trainingSession.teamSeasonId,
        })
      : null;
    return { teamSeasonPublication: team, releaseAccess: access };
  });

  const [seriesAllocations, sessionAllocations, facilities, participantRoster, { teamSeasonPublication, releaseAccess }, initialSuggestions] =
    await Promise.all([
      listAllocationsByTrainingSeries(tenantContext.id, trainingSession.trainingSeriesId),
      listAllocationsByTrainingSession(tenantContext.id, sessionId),
      getFacilitiesForTenant(tenantContext.id),
      getTrainingSessionParticipantRoster(tenantContext.id, sessionId),
      publication,
      canManage && (!session.user.effectiveUserId || session.user.effectiveUserId===session.user.id)
        ? trainingSource(tenantContext.id,sessionId).then(source=>trainingSuggestions(tenantContext.id,source,2)).catch(()=>null)
        : null,
    ]);

  const facilityGroups: FacilityGroup[] = facilities
    .filter((f) => f.status !== "ARCHIVED")
    .map((f) => ({
      facilityId: f.id,
      facilityName: f.name,
      facilityType: f.type as string,
      resources: f.resources
        .filter((r) => r.status !== "ARCHIVED")
        .map((r) => ({
          id: r.id,
          name: r.name,
          code: r.code,
          type: r.type,
          facilityId: f.id,
          facilityName: f.name,
          facilityType: f.type as string,
        })),
    }))
    .filter((fg) => fg.resources.length > 0);

  const allocationDisplay = resolveSeriesAllocationDisplay(seriesAllocations);

  const wochenplanerHref = buildTrainingSessionWochenplanerHref({
    sessionDate: trainingSession.date,
    teamSeasonId: trainingSession.teamSeasonId,
    timezone,
  });

  const trainingReleaseScopeLabel = `Training · ${trainingSession.teamName}`;
  const trainingReleaseContext = teamSeasonPublication
    ? {
        teamId: teamSeasonPublication.teamId,
        teamSeasonId: trainingSession.teamSeasonId,
        trainingSessionId: sessionId,
        sessionLabel: trainingReleaseScopeLabel,
        canManageRelease: releaseAccess?.canManageSource === true,
        releaseReadOnly: false,
      }
    : undefined;

  return (
    <PageShell fullWidth>
      <FormPagePattern
        eyebrow="Planung"
        title={pageTitle}
        description={scheduleContext ?? undefined}
        breadcrumbs={buildPlanningActivitiesBreadcrumbs(pageTitle, [
          { label: "Trainings", href: "/dashboard/training" },
        ])}
      >
    <ToastProvider>
      <PlanningEditorShell testId="training-session-edit-page">
        <TrainingSessionEditHeader
          backHref="/dashboard/training"
          backLabel={t("backNavTrainings")}
          title={pageTitle}
          scheduleContext={scheduleContext}
          seriesEditHref={buildTrainingSeriesEditHref(trainingSession.trainingSeriesId)}
          wochenplanerHref={wochenplanerHref}
          toSeriesLabel={t("toSeries")}
          wochenplanerLabel={t("showInWeekPlanner")}
          suppressPageChrome
        />

        <p className="text-xs leading-snug text-[var(--text-2)]" data-testid="training-session-edit-inheritance-intro">
          {t("inheritanceIntro")}
        </p>

        <TrainingSessionActivityTabShell
          uebersicht={
            <div className="space-y-3" data-testid="training-session-edit-operational-workspace">
              <PlanningEditorSection
                ariaLabelledBy="training-session-edit-datetime-heading"
                testId="training-session-edit-datetime-panel"
              >
                <TrainingSessionEditForm
                  key={sessionId+trainingSession.startAt}
                  initialSuggestions={initialSuggestions}
                  sessionId={trainingSession.id}
                  canManage={canManage}
                  isRescheduled={trainingSession.isRescheduled}
                  effectiveDate={trainingSession.date}
                  effectiveStartTime={effectiveStartTime}
                  effectiveEndTime={effectiveEndTime}
                  originalDate={trainingSession.originalDate}
                  originalStartTime={originalStartTime}
                  originalEndTime={originalEndTime}
                  timezone={trainingSession.timezone}
                  locale={locale}
                  seriesStandardLine={seriesStandardLine}
                  identityTitle={pageTitle}
                  tenantClubName={tenantContext.name}
                  teamSeasonId={trainingSession.teamSeasonId}
                  facilityVenueName={allocationDisplay.pitchName}
                />
              </PlanningEditorSection>

              <PlanningEditorSection testId="training-session-edit-allocations-panel">
                <TrainingSessionAllocationEditor
                  sessionId={trainingSession.id}
                  initialAllocations={sessionAllocations}
                  seriesAllocations={seriesAllocations}
                  facilityGroups={facilityGroups}
                  canManage={canManageOperationalAllocations}
                  sessionStartAt={trainingSession.startAt}
                  sessionEndAt={trainingSession.endAt}
                />
              </PlanningEditorSection>

              <PlanningEditorZeitstandardLink
                canManageFacilities={canManageFacilities}
                label={tPlanning("zeitstandardLink")}
              />
            </div>
          }
          teilnahme={
            <PlanningEditorSection
              className="space-y-2"
              ariaLabelledBy="training-session-edit-participation-heading"
              testId="training-session-edit-participation-panel"
            >
              <PlanningEditorSectionHeading
                id="training-session-edit-participation-heading"
                title={t("participationHeading")}
                description={t("participationDescription")}
              />
              <ParticipationRequestConfigEditor
                apiPath={`/api/training-sessions/${trainingSession.id}/participation-request`}
                timeZone={timezone}
                disabled={!canManage}
                layout="sessionEdit"
                values={{
                  participationResponseDueAt: trainingSession.participationResponseDueAt,
                  participationReminder1At: trainingSession.participationReminder1At,
                  participationReminder2At: trainingSession.participationReminder2At,
                  participationReminder1PresetKey: trainingSession.participationReminder1PresetKey,
                  participationReminder2PresetKey: trainingSession.participationReminder2PresetKey,
                }}
              />
              <TrainingSessionParticipantsPanel
                participants={participantRoster.participants}
                releaseContext={trainingReleaseContext}
              />
            </PlanningEditorSection>
          }
          planung={
            <PlanningEditorWorkSection
              headingId="training-session-edit-work-heading"
              testId="training-session-edit-work-section"
              persisted
              locale={locale}
              tasksPanel={
                <ContextRelatedTasksPanel
                  contextType="TRAINING"
                  contextId={trainingSession.trainingSeriesId}
                  locale={locale}
                  timeZone={timezone}
                />
              }
              requirementsPanel={
                <ContextRelatedRequirementsPanel
                  resourceType="TRAINING"
                  resourceId={trainingSession.trainingSeriesId}
                  locale={locale}
                />
              }
            />
          }
          kommunikation={
            <PlanningEditorCollaborationSection
              headingId="training-session-edit-collaboration-heading"
              testId="training-session-edit-collaboration-section"
              persisted
              tenantSlug={tenantContext.key}
              targetType="TRAINING"
              targetId={sessionId}
              canEdit={canManage}
              currentUserId={session.user?.id ?? null}
              locale={locale}
              timezone={timezone}
            />
          }
          mehr={
            teamSeasonPublication ? (
              <SceFeatureCard
                title="Publikation"
                description="Steuere, wo diese Trainingseinheit sichtbar ist."
                icon={getSceActivitySemanticIcon("publication")}
                testId="training-session-edit-mehr-publication"
              >
                <PlanningPublicationPanel
                  testId="training-session-edit-publication-panel"
                  showIntro={false}
                >
                  <TrainingRecordPublicationSection
                    teamId={teamSeasonPublication.teamId}
                    teamSeasonId={trainingSession.teamSeasonId}
                    initialPublication={{
                      trainingWebsiteVisible: teamSeasonPublication.trainingWebsiteVisible,
                      infoboardVisible: teamSeasonPublication.infoboardVisible,
                    }}
                    canEditTeamPublication={canEditTeamPublication}
                    teamSettingsHref={`/dashboard/teams/${teamSeasonPublication.teamId}/settings`}
                  />
                </PlanningPublicationPanel>
              </SceFeatureCard>
            ) : (
              <p className="text-sm text-[var(--text-2)]">Keine weiteren Optionen.</p>
            )
          }
        />
      </PlanningEditorShell>
    </ToastProvider>
      </FormPagePattern>
    </PageShell>
  );
}
