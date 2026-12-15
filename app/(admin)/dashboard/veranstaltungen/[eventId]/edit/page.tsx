import { dashboardPhase, dashboardStartup } from "@/lib/dashboard/preview-startup";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FormPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import { buildPlanningActivitiesBreadcrumbs } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { hasPermission } from "@/lib/permissions/has-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getClubEventEditor } from "@/lib/events/club-events-service";
import { listClubEditorAllocations } from "@/lib/events/event-facility-allocation-service";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";
import PlanningEditorShell from "@/components/admin/shared/planning-editor/PlanningEditorShell";
import VeranstaltungEditPlanningHeader from "@/components/admin/veranstaltungen/VeranstaltungEditPlanningHeader";
import { resolveSceClubEventPresentation } from "@/lib/sporting-activity-presentation/canonical/adapters/club-event";
import { VeranstaltungEditSubmitProvider } from "@/components/admin/veranstaltungen/VeranstaltungEditSubmitContext";
import VeranstaltungEditTopSaveButton from "@/components/admin/veranstaltungen/VeranstaltungEditTopSaveButton";
import VeranstaltungEditTopCancelButton from "@/components/admin/veranstaltungen/VeranstaltungEditTopCancelButton";
import PlanningEditorSection from "@/components/admin/shared/planning-editor/PlanningEditorSection";
import PlanningEditorSectionHeading from "@/components/admin/shared/planning-editor/PlanningEditorSectionHeading";
import VeranstaltungEditForm from "@/components/admin/veranstaltungen/VeranstaltungEditForm";
import ContextRelatedTasksPanel from "@/components/admin/aufgaben/contextual/ContextRelatedTasksPanel";
import ContextualTaskCreateTriggerServer from "@/components/admin/aufgaben/contextual/ContextualTaskCreateTriggerServer";
import PlanningEditorWorkSection from "@/components/admin/shared/planning-editor/PlanningEditorWorkSection";
import PlanningEditorCollaborationSection from "@/components/admin/shared/planning-editor/PlanningEditorCollaborationSection";
import PlanningEditorParticipantsSection from "@/components/admin/shared/planning-editor/PlanningEditorParticipantsSection";
import ClubEventInvitees from "@/components/admin/veranstaltungen/ClubEventInvitees";
import ContextRelatedRequirementsPanel from "@/components/admin/aufgaben/contextual/ContextRelatedRequirementsPanel";
import { ParticipationRequestConfigEditor } from "@/components/admin/participation/ParticipationRequestConfigEditor";
import {
  loadClubEventPlanningParticipants,
} from "@/lib/planning/load-club-event-planning-participants";
import ClubEventParticipationAudienceEditor from "@/components/admin/veranstaltungen/ClubEventParticipationAudienceEditor";
import { getTranslations } from "next-intl/server";

type Props = { params: Promise<{ eventId: string }> };

async function Invitees({ tenantId, eventId }: { tenantId: string; eventId: string }) {
  const participants = await loadClubEventPlanningParticipants(tenantId, eventId, { reconcile: true });
  // Avoid serializing identical role and badge metadata for every invitee.
  return <ClubEventInvitees rows={participants.people.map(p => [p.id, p.displayName, p.participationStatus ?? "OPEN"])} />;
}

export default async function VeranstaltungEditPage({ params }: Props) {
  // Both checks depend on the same request-scoped session. No editor data
  // is queried until permission and active tenant resolution have completed.
  const [session, tenantContext, { eventId }] = await Promise.all([
    requireAnyPermission([PERMISSIONS.EVENTS_VIEW, PERMISSIONS.EVENTS_MANAGE]),
    getActiveTenant(),
    params,
  ]);
  if (!tenantContext) notFound();
  const authorizedAt = dashboardPhase();
  const canManage = hasPermission(session, PERMISSIONS.EVENTS_MANAGE);

  const [editor, initialFacilityAllocations, facilities] = await Promise.all([
    getClubEventEditor(tenantContext.id, eventId),
    listClubEditorAllocations(tenantContext.id, eventId),
    getFacilitiesForTenant(tenantContext.id),
  ]);
  if (!editor) notFound();
  const { event, participationFields } = editor;
  const editorAt = dashboardPhase();

  function facilityGroupsForTypes(types: readonly string[]): FacilityGroup[] {
    return facilities
      .filter((f) => f.status !== "ARCHIVED")
      .map((f) => ({
        facilityId: f.id,
        facilityName: f.name,
        facilityType: f.type as string,
        resources: f.resources
          .filter((r) => r.status !== "ARCHIVED" && types.includes(r.type))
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
  }

  const pitchHallFacilityGroups = facilityGroupsForTypes(["FULL_PITCH", "HALF_PITCH"]);
  const dressingRoomFacilityGroups = facilityGroupsForTypes(["DRESSING_ROOM"]);
  const otherFacilityGroups = facilityGroupsForTypes(["OTHER"]);

  const locale = tenantContext.locale ?? "de-CH";
  const timeZone = tenantContext.timezone ?? "Europe/Zurich";
  const t = await getTranslations("Veranstaltungen.editor.edit");
  const tWork = await getTranslations("PlanningEditor.operational.work");
  const tParticipation = await getTranslations("TrainingCenter.sessionEdit");

  const sceContextModel = resolveSceClubEventPresentation({
    event,
    tenantClubName: tenantContext.name ?? null,
    tenantLogoUrl: tenantContext.logoUrl ?? null,
  });

  const tasksPanel = (
    <ContextRelatedTasksPanel
      contextType="CLUB_EVENT"
      contextId={event.id}
      locale={locale}
      timeZone={timeZone}
    />
  );

  const operationalTeilnahmeSections = (
    <PlanningEditorParticipantsSection
      headingId="veranstaltung-edit-participants-heading"
      testId="veranstaltung-edit-participants-section"
      persisted
    >
      <ClubEventParticipationAudienceEditor eventId={event.id} disabled={!canManage} />
      <Suspense fallback={<p role="status">Teilnehmende werden geladen …</p>}>
        <Invitees tenantId={tenantContext.id} eventId={eventId} />
      </Suspense>
    </PlanningEditorParticipantsSection>
  );

  const operationalPlanungSections = (
    <PlanningEditorWorkSection
      headingId="veranstaltung-edit-work-heading"
      testId="veranstaltung-edit-work-section"
      persisted
      locale={locale}
      tasksPanel={tasksPanel}
      requirementsPanel={
        <ContextRelatedRequirementsPanel
          resourceType="CLUB_EVENT"
          resourceId={event.id}
          locale={locale}
        />
      }
    />
  );

  const operationalKommunikationSections = (
    <PlanningEditorCollaborationSection
      headingId="veranstaltung-edit-collaboration-heading"
      testId="veranstaltung-edit-collaboration-section"
      persisted
      tenantSlug={tenantContext.key}
      targetType="CLUB_EVENT"
      targetId={event.id}
      canEdit={canManage}
      currentUserId={session.user?.id ?? null}
      locale={locale}
      timezone={timeZone}
    />
  );

  const operationalRailSections = (
    <PlanningEditorSection
      className="space-y-2"
      ariaLabelledBy="veranstaltung-edit-participation-rail-heading"
      testId="veranstaltung-edit-participation-rail"
    >
      <PlanningEditorSectionHeading
        id="veranstaltung-edit-participation-rail-heading"
        title={tParticipation("participationHeading")}
        description={tParticipation("participationDescription")}
      />
      <ParticipationRequestConfigEditor
        apiPath={`/api/events/${event.id}/participation-request`}
        timeZone={timeZone}
        disabled={!canManage}
        layout="sessionEdit"
        values={{
          participationResponseDueAt:
            participationFields?.participationResponseDueAt?.toISOString() ?? null,
          participationReminder1At:
            participationFields?.participationReminder1At?.toISOString() ?? null,
          participationReminder2At:
            participationFields?.participationReminder2At?.toISOString() ?? null,
          participationReminder1PresetKey:
            participationFields?.participationReminder1PresetKey ?? null,
          participationReminder2PresetKey:
            participationFields?.participationReminder2PresetKey ?? null,
        }}
      />
    </PlanningEditorSection>
  );

  return (
    <PageShell fullWidth>
      <FormPagePattern
        eyebrow="Planung"
        title={event.title}
        description={t("description")}
        breadcrumbs={buildPlanningActivitiesBreadcrumbs(event.title, [
          { label: "Veranstaltungen", href: "/dashboard/veranstaltungen" },
        ])}
      >
    {authorizedAt !== undefined && (
      <span hidden data-sce-startup={dashboardStartup()} data-access-ms={authorizedAt} data-editor-ms={editorAt} />
    )}
    <VeranstaltungEditSubmitProvider>
      <PlanningEditorShell testId="veranstaltung-edit-page">
        <VeranstaltungEditPlanningHeader
          backHref="/dashboard/veranstaltungen"
          backLabel={t("backNav")}
          model={sceContextModel}
          fmtCfg={{ locale, timezone: timeZone }}
          suppressBackNav
          backLinkTestId="veranstaltung-edit-back-link"
          testId="veranstaltung-edit-header"
          contextTestId="veranstaltung-edit-schedule-context"
          actions={
            <>
              {canManage ? <VeranstaltungEditTopSaveButton /> : null}
              {canManage ? <VeranstaltungEditTopCancelButton /> : null}
              <Suspense fallback={null}>
              <ContextualTaskCreateTriggerServer
                contextType="CLUB_EVENT"
                contextId={event.id}
                variant="button"
                label={tWork("createTask")}
                locale={locale}
                timeZone={timeZone}
                activation="inlinePanel"
              />
              </Suspense>
            </>
          }
        />


        {!canManage ? (
          <div className="fca-status-box fca-status-box-warning" data-testid="veranstaltung-edit-readonly-notice">
            {t("readOnlyNotice")}
          </div>
        ) : null}

        <VeranstaltungEditForm
          event={event}
          timeZone={tenantContext.timezone}
          canManage={canManage}
          operationalTeilnahmeSections={operationalTeilnahmeSections}
          operationalPlanungSections={<Suspense fallback={<p role="status">Planung wird geladen …</p>}>{operationalPlanungSections}</Suspense>}
          operationalKommunikationSections={<Suspense fallback={<p role="status">Kommunikation wird geladen …</p>}>{operationalKommunikationSections}</Suspense>}
          operationalRailSections={operationalRailSections}
          pitchHallFacilityGroups={pitchHallFacilityGroups}
          dressingRoomFacilityGroups={dressingRoomFacilityGroups}
          otherFacilityGroups={otherFacilityGroups}
          initialFacilityAllocations={initialFacilityAllocations}
        />
      </PlanningEditorShell>
    </VeranstaltungEditSubmitProvider>
      </FormPagePattern>
    </PageShell>
  );
}
