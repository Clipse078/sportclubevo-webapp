import { requirePermission } from "@/lib/permissions/require-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PageShell } from "@/components/ui/page";
import { ToastProvider } from "@/components/ui/ToastProvider";
import TeamRegistrationWizard from "@/components/admin/teams/registration/TeamRegistrationWizard";
import { readTeamRegistrationEligibility, teamRegistrationScopeKey } from "@/lib/teams/team-registration-eligibility";
import { redirect } from "next/navigation";

/** DS2-07A — TeamRegistrationWizard composes SceWorkspaceChrome (client boundary). */
export default async function TeamRegisterPage() {
  const session = await requirePermission(PERMISSIONS.TEAMS_MANAGE);
  const result = await readTeamRegistrationEligibility(session.user, false);
  if (!result.ok) redirect("/dashboard/teams");

  // Pre-existing bug fix (unrelated to TEAM-IDENTITY-01, discovered while
  // manually verifying this page): TeamRegistrationWizard calls useToast()
  // on submit, but no ancestor ever rendered <ToastProvider>, so submitting
  // the wizard always threw "useToast must be used inside <ToastProvider>".
  return (
    <ToastProvider>
      <PageShell fullWidth>
        <TeamRegistrationWizard key={teamRegistrationScopeKey(session.user)} eligibilityContext={teamRegistrationScopeKey(session.user)} initialData={result.data} />
      </PageShell>
    </ToastProvider>
  );
}
