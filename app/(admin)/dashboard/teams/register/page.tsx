import { requirePermission } from "@/lib/permissions/require-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PageShell } from "@/components/ui/page";
import TeamRegistrationWorkspace from "@/components/admin/teams/registration/TeamRegistrationWorkspace";
import { readTeamRegistrationEligibility, teamRegistrationScopeKey } from "@/lib/teams/team-registration-eligibility";
import { redirect } from "next/navigation";

/** DS2-07A — server-render the exact authorized form, without serializing
 * unused legacy wizard metadata into the initial RSC payload. */
export default async function TeamRegisterPage() {
  const session = await requirePermission(PERMISSIONS.TEAMS_MANAGE);
  const result = await readTeamRegistrationEligibility(session.user, false);
  if (!result.ok) redirect("/dashboard/teams");

  const scope = teamRegistrationScopeKey(session.user);
  const data = result.data;
  const initialData = {
    seasons: data.seasons.map(({ id, name, isActive, lifecycleStatusLabel }) => ({ id, name, isActive, lifecycleStatusLabel })),
    orgUnits: data.orgUnits.map(({ id, name, defaultMembershipName }) => ({ id, name, defaultMembershipName })),
    existingTeams: data.existingTeams.map(({ id, name, slug, websiteVisible, infoboardVisible }) => ({ id, name, slug, websiteVisible, infoboardVisible })),
    tenantConfig: data.tenantConfig,
    eligibleCompetitions: data.eligibleCompetitions,
    unmappedFederationTeams: data.unmappedFederationTeams,
    optionalDataLoaded: data.optionalDataLoaded,
  };
  return (
    <PageShell fullWidth>
      <TeamRegistrationWorkspace key={scope} eligibilityContext={scope} initialData={initialData} />
    </PageShell>
  );
}
