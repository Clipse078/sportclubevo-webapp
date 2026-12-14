import { capacityPreview } from "@/lib/db/preview-capacity";
import { PLANNING_EDITOR_MAX_WIDTH_CLASS } from "@/components/admin/shared/planning-editor/planning-editor-layout";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import {
  getMatchcenterMatchDetail,
  type MatchcenterQueryDatabase,
} from "@/lib/matchcenter/query-service";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import MatchcenterDetail from "@/components/admin/matchcenter/MatchcenterDetail";
import ResultateReturnLink from "@/components/admin/matchcenter/ResultateReturnLink";
import { resolveSpieldetailsBackHref } from "@/lib/matchcenter/sfv-spieldetails-href";
import { DetailPagePattern } from "@/components/ui/patterns";
import { buildPlanningActivitiesBreadcrumbs } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import { hasPermission } from "@/lib/permissions/has-permission";
import PlanningEditorParticipantsSection from "@/components/admin/shared/planning-editor/PlanningEditorParticipantsSection";
import PlanningParticipantsList from "@/components/admin/shared/planning-editor/PlanningParticipantsList";
import PlanningEditorCollaborationSection from "@/components/admin/shared/planning-editor/PlanningEditorCollaborationSection";
import MatchSquadSection from "@/components/admin/matchcenter/MatchSquadSection";
import {
  resolveIntegratedMatchSquadWorkspace,
  shouldRenderMatchTeilnehmerDetailedPlayerRoster,
} from "@/lib/match-squad/integrated-workspace";
import { loadMatchPlanningParticipants } from "@/lib/planning/load-match-planning-participants";
import { ToastProvider } from "@/components/ui/ToastProvider";
import {
  getMatchResourceOptionsForTenant,
  getFacilityResourcesByCodesForTenant,
  getFacilitiesForTenant,
  withRequiredCodes,
} from "@/lib/facilities/queries";
import { classifyFacilityResourceType } from "@/lib/training/allocation-groups";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";

type MatchcenterDetailPageProps = {
  params: Promise<{
    matchId: string;
  }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function MatchcenterDetailPage({
  params,
  searchParams,
}: MatchcenterDetailPageProps) {
  // ADMIN-DELETE-02A: a delegated user may hold matches.delete without
  // events.view/events.manage — they must still be able to reach this page
  // to exercise the permanent-delete action gated below (mirrors
  // app/(admin)/dashboard/teams/[teamId]/page.tsx, ADMIN-DELETE-01B).
  // Isolated QA only. Use request-local elapsed times without identifiers.
  const timings = capacityPreview() ? new Map<string, number>() : null;
  const started = performance.now();
  async function measure<T>(label: string, work: Promise<T>) {
    if (!timings) return work;
    const start = performance.now();
    const value = await work;
    timings.set(label, Math.round(performance.now() - start));
    return value;
  }
  const session = await measure("session", requireAnyPermission([
    PERMISSIONS.EVENTS_VIEW,
    PERMISSIONS.EVENTS_MANAGE,
    PERMISSIONS.MATCHES_DELETE,
  ]));

  const tenantContext = await measure("tenant", getActiveTenant());

  if (!tenantContext) {
    notFound();
  }

  const tenantId = tenantContext.id;

  const { matchId } = await params;
  const resolvedSearchParams = await searchParams;
  const resultateBackHref = resolveSpieldetailsBackHref({
    from: firstParam(resolvedSearchParams.from),
    month: firstParam(resolvedSearchParams.month),
    teamId: firstParam(resolvedSearchParams.teamId),
  });
  const fromResultate = Boolean(firstParam(resolvedSearchParams.from)?.trim());

  /*
   * Prisma's generated delegate is adapted locally to the deliberately narrow,
   * tested Matchcenter query contract. The query service itself remains the
   * tenant-isolated source of truth.
   */
  const matchcenterDatabase =
    prisma as unknown as MatchcenterQueryDatabase;

  // Start independent reads after tenant authorization. Keep historical codes match-scoped.
  const userId = session.user?.effectiveUserId ?? session.user?.id ?? "";
  const [match, { pitches: activePitchOptions, rooms: activeDressingRoomOptions }, facilities,
    tenantClubCrestUrl, integratedMatchSquadWorkspace] = await Promise.all([
    measure("match", getMatchcenterMatchDetail(matchcenterDatabase, { tenantId, eventId: matchId })),
    measure("options", getMatchResourceOptionsForTenant(tenantId)),
    measure("facilities", getFacilitiesForTenant(tenantId)),
    measure("crest", getTenantClubCrestUrlCached(tenantId)),
    userId
      ? measure("squad", resolveIntegratedMatchSquadWorkspace({
          tenantId,
          tenantKey: tenantContext.key,
          userId,
          matchEventId: matchId,
        }))
      : { available: false as const },
  ]);

  if (!match) {
    notFound();
  }

  const canManageMappings = hasPermission(session, PERMISSIONS.EVENTS_MANAGE);
  const canManageOperationalAllocations =
    canManageMappings ||
    hasPermission(session, PERMISSIONS.PLANNING_ALLOCATIONS_MANAGE);

  // ADMIN-DELETE-02A: permanent "Löschen" gating — deliberately independent
  // of events.manage (manage alone must never authorize deletion).
  const canDelete = hasPermission(session, PERMISSIONS.MATCHES_DELETE);
  // ORG-ACCESS-03: planning workflow action visibility.
  // Coordinator = tenant-wide EVENTS_MANAGE → can validate/reopen.
  // Scoped user = no tenant-wide EVENTS_MANAGE → can submit DRAFT manual records.
  // Provider-owned records (SFV/CLUBCORNER_FVNWS/CSV_EXCEL_IMPORT) are never
  // exposed to scoped mutation regardless of stage.
  const PROTECTED_SOURCES = new Set(["SFV", "CLUBCORNER_FVNWS", "CSV_EXCEL_IMPORT"]);
  const isProtectedSource = PROTECTED_SOURCES.has(match.source.eventSource);
  // isCoordinator drives validate/reopen; submit is shown for non-coordinator
  // on DRAFT records (the actual authz check happens server-side in the endpoint).
  const isCoordinatorForPlanning = canManageMappings;
  const canSubmitPlanning = !isProtectedSource && !canManageMappings && match.reviewStage === "DRAFT";
  const canValidatePlanning = !isProtectedSource && canManageMappings;

  // MASTERDATA-CONSISTENCY-02 — canonical, tenant-scoped, active resource
  // options for the operational pitch/dressing-room selectors, replacing the
  // static FCA_PITCH_ALLOCATIONS / FCA_DRESSING_ROOMS registries. Any code
  // already persisted on this match (even archived/renamed-away) is merged
  // back in via withRequiredCodes() so existing allocations remain readable
  // and are never silently cleared.
  const requiredPitchCodes = [match.operational.pitchCode];
  const requiredRoomCodes = [
    match.operational.homeDressingRoomCode,
    match.operational.awayDressingRoomCode,
  ];

  // Only archived or renamed allocations require a historical lookup.
  const historicalCodes = [
    ...requiredPitchCodes.filter(code => !activePitchOptions.some(option => option.code === code)),
    ...requiredRoomCodes.filter(code => !activeDressingRoomOptions.some(option => option.code === code)),
  ].filter((code): code is string => Boolean(code));
  const historicalNamesByCode = historicalCodes.length
    ? await measure("history", getFacilityResourcesByCodesForTenant(historicalCodes, tenantId))
    : undefined;

  function buildFacilityGroups(group: "PITCH_HALL" | "DRESSING_ROOM"): FacilityGroup[] {
    return facilities
      .map((facility) => ({
        facilityId: facility.id,
        facilityName: facility.name,
        facilityType: facility.type as string,
        resources: facility.resources
          .filter((resource) => classifyFacilityResourceType(resource.type) === group)
          .map((resource) => ({
            id: resource.id,
            name: resource.name,
            code: resource.code,
            type: resource.type,
            facilityId: facility.id,
            facilityName: facility.name,
            facilityType: facility.type as string,
          })),
      }))
      .filter((fg) => fg.resources.length > 0);
  }

  const pitchHallFacilityGroups = buildFacilityGroups("PITCH_HALL");
  const dressingRoomFacilityGroups = buildFacilityGroups("DRESSING_ROOM");


  const pitchOptions = withRequiredCodes(
    activePitchOptions,
    requiredPitchCodes,
    historicalNamesByCode,
  );
  const dressingRoomOptions = withRequiredCodes(
    activeDressingRoomOptions,
    requiredRoomCodes,
    historicalNamesByCode,
  );

  const locale = tenantContext.locale ?? "de-CH";
  const timeZone = tenantContext.timezone ?? "Europe/Zurich";
  const showTeilnehmerDetailedPlayerRoster = shouldRenderMatchTeilnehmerDetailedPlayerRoster({
    eventKind: "MATCH",
    integratedMatchSquadWorkspaceAvailable: integratedMatchSquadWorkspace.available,
  });

  const participantPresentation = showTeilnehmerDetailedPlayerRoster
    ? await measure("participants", loadMatchPlanningParticipants(tenantContext.id, {
        teamId: match.teamId,
        seasonId: match.seasonId,
        matchEventId: match.id,
      }))
    : null;

  const participantsSection = showTeilnehmerDetailedPlayerRoster ? (
    <PlanningEditorParticipantsSection
      headingId="spiele-edit-participants-heading"
      testId="spiele-edit-participants-section"
      persisted
    >
      <PlanningParticipantsList people={participantPresentation?.people ?? []} />
    </PlanningEditorParticipantsSection>
  ) : null;

  const matchSquadSection = integratedMatchSquadWorkspace.available ? (
    <MatchSquadSection matchId={match.id} timeZone={timeZone} />
  ) : null;

  const collaborationSection = (
    <PlanningEditorCollaborationSection
      headingId="spiele-edit-collaboration-heading"
      testId="spiele-edit-collaboration-section"
      persisted
      tenantSlug={tenantContext.key}
      targetType="MATCH"
      targetId={match.id}
      canEdit={canManageMappings}
      currentUserId={session.user?.id ?? null}
      locale={locale}
      timezone={timeZone}
    />
  );

  const matchTitle = match.title?.trim() || "Spieldetail";

  return (
    <ToastProvider>
      {timings && <span hidden data-match-timing={JSON.stringify({
        ...Object.fromEntries(timings), total: Math.round(performance.now() - started),
      })} />}
      <DetailPagePattern
        className={PLANNING_EDITOR_MAX_WIDTH_CLASS}
        title="Matchcenter"
        breadcrumbs={buildPlanningActivitiesBreadcrumbs(matchTitle, [
          { label: "Spiele", href: "/dashboard/matchcenter" },
        ])}
        headerActions={
          fromResultate ? (
            <ResultateReturnLink href={resultateBackHref} testId="matchcenter-record-resultate-back" />
          ) : undefined
        }
      >
      <MatchcenterDetail
        match={match}
        locale={locale}
        timezone={timeZone}
        canManageMappings={canManageMappings}
        canManageOperationalAllocations={canManageOperationalAllocations}
        canDelete={canDelete}
        pitchOptions={pitchOptions}
        dressingRoomOptions={dressingRoomOptions}
        pitchHallFacilityGroups={pitchHallFacilityGroups}
        dressingRoomFacilityGroups={dressingRoomFacilityGroups}
        canSubmitPlanning={canSubmitPlanning}
        canValidatePlanning={canValidatePlanning}
        isProtectedSource={isProtectedSource}
        tenantLogoUrl={tenantClubCrestUrl}
        participantsSection={participantsSection}
        matchSquadSection={matchSquadSection}
        collaborationSection={collaborationSection}
      />
      </DetailPagePattern>
    </ToastProvider>
  );
}