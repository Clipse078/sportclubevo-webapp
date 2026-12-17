import { Suspense } from "react";
import type { MatchcenterMatchDetail } from "@/lib/matchcenter/types";
import type { FacilityResourceOption } from "@/lib/facilities/resource-options";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";
import { PageShell } from "@/components/ui/page/PageShell";
import SpieleMatchRecordWorkspace from "@/components/admin/matchcenter/record/SpieleMatchRecordWorkspace";
import ContextRelatedTasksPanel from "@/components/admin/aufgaben/contextual/ContextRelatedTasksPanel";
import ContextRelatedRequirementsPanel from "@/components/admin/aufgaben/contextual/ContextRelatedRequirementsPanel";
import ContextualTaskCreateTriggerServer from "@/components/admin/aufgaben/contextual/ContextualTaskCreateTriggerServer";
import { buildMatchWochenplanerHref } from "@/lib/matchcenter/wochenplaner-deep-links";

type MatchcenterDetailProps = {
  match: MatchcenterMatchDetail;
  locale?: string;
  timezone?: string;
  canManageMappings?: boolean;
  canManageOperationalAllocations?: boolean;
  canDelete?: boolean;
  pitchOptions?: FacilityResourceOption[];
  dressingRoomOptions?: FacilityResourceOption[];
  pitchHallFacilityGroups?: FacilityGroup[];
  dressingRoomFacilityGroups?: FacilityGroup[];
  canSubmitPlanning?: boolean;
  canValidatePlanning?: boolean;
  isProtectedSource?: boolean;
  tenantLogoUrl?: string | null;
  participantsSection?: React.ReactNode;
  matchSquadSection?: React.ReactNode;
  collaborationSection?: React.ReactNode;
};

export default function MatchcenterDetail({
  match,
  locale = "de-CH",
  timezone = "Europe/Zurich",
  canManageMappings = false,
  canManageOperationalAllocations = false,
  canDelete = false,
  pitchOptions = [],
  dressingRoomOptions = [],
  pitchHallFacilityGroups,
  dressingRoomFacilityGroups,
  canSubmitPlanning = false,
  canValidatePlanning = false,
  isProtectedSource = false,
  tenantLogoUrl = null,
  participantsSection,
  matchSquadSection,
  collaborationSection,
}: MatchcenterDetailProps) {
  void canSubmitPlanning;

  const wochenplanerHref = buildMatchWochenplanerHref({
    startAt: match.startAt,
    teamId: match.teamSeasonId,
    timezone,
  });

  return (
    <PageShell fullWidth>
      <SpieleMatchRecordWorkspace
        match={match}
        locale={locale}
        timezone={timezone}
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
        tenantLogoUrl={tenantLogoUrl}
        wochenplanerHref={wochenplanerHref}
        createTaskAction={
          <Suspense fallback={null}>
            <ContextualTaskCreateTriggerServer
              contextType="MATCH"
              contextId={match.id}
              variant="menuItem"
              locale={locale}
              timeZone={timezone}
              activation="inlinePanel"
            />
          </Suspense>
        }
        relatedTasksPanel={
          <Suspense fallback={null}>
            <ContextRelatedTasksPanel
              contextType="MATCH"
              contextId={match.id}
              locale={locale}
              timeZone={timezone}
            />
          </Suspense>
        }
        relatedRequirementsPanel={
          <Suspense fallback={null}>
            <ContextRelatedRequirementsPanel
              resourceType="MATCH"
              resourceId={match.id}
              locale={locale}
            />
          </Suspense>
        }
        participantsSection={participantsSection}
        matchSquadSection={matchSquadSection}
        collaborationSection={collaborationSection}
      />
    </PageShell>
  );
}
