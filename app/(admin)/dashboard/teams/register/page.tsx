import { requirePermission } from "@/lib/permissions/require-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PageShell } from "@/components/ui/page";
import { ToastProvider } from "@/components/ui/ToastProvider";
import TeamRegistrationWorkspace from "@/components/admin/teams/registration/TeamRegistrationWorkspace";
import { readTeamRegistrationEligibleData } from "@/lib/teams/team-registration-eligible-data";

export const dynamic = "force-dynamic";

/** DS2-07A — TeamRegistrationWorkspace composes SceWorkspaceChrome (client boundary). */
export default async function TeamRegisterPage() {
  await requirePermission(PERMISSIONS.TEAMS_MANAGE);
  // The exact API authority is re-used, including the live membership and
  // separate people-access projection, before serialization. Do not cache.
  const initial = await readTeamRegistrationEligibleData().catch(() => ({ ok:false as const, status:500, error:"Registrierungsdaten nicht verfügbar." }));
  const initialData = initial.ok && initial.data.tenantConfig ? initial.data : null;
  const initialError = initial.ok && !initial.data.tenantConfig ? "Aktiver Mandant erforderlich." : "Registrierungsdaten konnten nicht geladen werden.";


  // Pre-existing bug fix (unrelated to TEAM-IDENTITY-01, discovered while
  // manually verifying this page): TeamRegistrationWorkspace calls useToast()
  // on submit, but no ancestor ever rendered <ToastProvider>, so submitting
  // the wizard always threw "useToast must be used inside <ToastProvider>".
  return (
    <ToastProvider>
      <PageShell fullWidth>
        <TeamRegistrationWorkspace initialData={initialData} initialError={initialData ? null : initialError} />
      </PageShell>
    </ToastProvider>
  );
}
