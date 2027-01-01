import { requirePermission } from "@/lib/permissions/require-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PageShell } from "@/components/ui/page";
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

  // Registration reports failures inline and navigates after a successful write.
  // Keep its authorised SSR form independent of an unused toast client boundary.
  return (
    <PageShell fullWidth>
      <TeamRegistrationWorkspace initialData={initialData} initialError={initialData ? null : initialError} />
    </PageShell>
  );
}
