import { hasPermission } from "@/lib/permissions/has-permission";
import { FormPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import { buildPlanningActivitiesBreadcrumbs } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import MatchCreateForm from "@/components/admin/matchcenter/MatchCreateForm";
import SpieleRecordWorkspaceShell from "@/components/admin/matchcenter/record/SpieleRecordWorkspaceShell";
import { SPIELE_RECORD_WORKSPACE_SURFACE_CLASS } from "@/components/admin/matchcenter/record/spiele-record-layout";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { planningEntry, retainsPlanningAccess } from "@/lib/sce/activity-create/planning-entry-membership.server";
import { loadMatchComposerCreateSurfaceProps } from "@/lib/matchcenter/composer/load-match-composer-create-surface-props.server";
import { loadMatchEffectiveGovernanceForSession } from "@/lib/matchcenter/composer/load-effective-governance-server";
import { getMatchComposerDraftForCreatorResume } from "@/lib/matchcenter/composer/match-composer-draft-access.server";
import { resolvePersonIdForUser } from "@/lib/sce/activity-governance/persistence/resolve-person-id";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { SCE_ACTIVITY_DEFAULT_PUBLICATION_AUTHORITY } from "@/lib/sce/activity-governance/types";

type Props = {
  searchParams?: Promise<{ draftId?: string }>;
};

export default async function NewMatchCenterPage({ searchParams }: Props) {
  const session = await requireAnyPermission([PERMISSIONS.EVENTS_MANAGE, PERMISSIONS.EVENTS_VIEW]);

  const tenantContext = await getActiveTenant();
  if (!tenantContext) notFound();
  const entry = await planningEntry(session, tenantContext.id);
  if (!entry) notFound();
  const { userId } = entry;

  const tenantClubCrestUrl = await getTenantClubCrestUrlCached(tenantContext.id);

  const [surfaceProps, effectiveGovernance, resolvedParams, personId] = await Promise.all([
    loadMatchComposerCreateSurfaceProps({
      tenantId: tenantContext.id,
      userId,
      tenantClubName: tenantContext.name,
      tenantLogoUrl: tenantClubCrestUrl,
    }),
    loadMatchEffectiveGovernanceForSession({ tenantId: tenantContext.id }),
    searchParams ?? Promise.resolve(undefined),
    resolvePersonIdForUser(tenantContext.id, userId),
  ]);

  const params = resolvedParams ?? {};
  const draftId = params.draftId?.trim() || null;
  let initialResumeDraft = null;
  if (draftId && personId) {
    const personDraft = await getMatchComposerDraftForCreatorResume({
      tenantId: tenantContext.id,
      draftId,
      actorPersonId: personId,
    });
    if (personDraft) {
      initialResumeDraft = { draftId: personDraft.draftId, payload: personDraft.payload };
    }
  }

  const t = await getTranslations("PlanningEditor.match.create");

  const needed = hasPermission(session, PERMISSIONS.EVENTS_MANAGE)
    ? PERMISSIONS.EVENTS_MANAGE : PERMISSIONS.EVENTS_VIEW;
  if (!await retainsPlanningAccess(entry, needed)) notFound();

  return (
    <PageShell>
      <FormPagePattern
        eyebrow="Planung"
        title={t("title")}
        description={t("description")}
        breadcrumbs={buildPlanningActivitiesBreadcrumbs(t("title"), [
          { label: "Spiele", href: "/dashboard/matchcenter" },
        ])}
      >
    <SpieleRecordWorkspaceShell
      breadcrumbs={[]}
      backLabel={t("backNav")}
      header={null}
      hideNavChrome
      testId="spiele-match-create-workspace"
    >
      <div className={SPIELE_RECORD_WORKSPACE_SURFACE_CLASS}>
        <MatchCreateForm
          activeSeasonId={surfaceProps.activeSeasonId}
          teamOptions={surfaceProps.teamOptions}
          pitchHallFacilityGroups={surfaceProps.pitchHallFacilityGroups}
          dressingRoomFacilityGroups={surfaceProps.dressingRoomFacilityGroups}
          tenantClubName={surfaceProps.tenantClubName}
          tenantLogoUrl={surfaceProps.tenantLogoUrl}
          containerMode="page"
          effectiveGovernance={
            effectiveGovernance ?? {
              activityType: "MATCH",
              personId: "anonymous",
              mayCreate: true,
              publicationAuthority: SCE_ACTIVITY_DEFAULT_PUBLICATION_AUTHORITY,
              approvalStrategy: "ANY_ONE",
              validatorPersonIds: [],
            }
          }
          initialDraftId={draftId}
          initialResumeDraft={initialResumeDraft}
        />
      </div>
    </SpieleRecordWorkspaceShell>
      </FormPagePattern>
    </PageShell>
  );
}
