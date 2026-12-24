import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { notFound, redirect } from "next/navigation";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import ProcessForm from "@/components/admin/club-development/ProcessForm";
import { ClubDevelopmentFormWorkflowShell } from "@/components/sce/club-development/ClubDevelopmentFormWorkflowShell";
import { PageShell } from "@/components/ui/page";
import { FormPagePattern } from "@/components/ui/patterns";

export default async function NewProcessPage() {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const tenantId = session.user.activeTenantId;
  if (!tenantId) notFound();
  const actor = await getActorContext(session.user, tenantId);
  if (actor.tenantId !== tenantId) notFound();
  if (!actor.permissionKeys.includes(PERMISSIONS.INITIATIVES_MANAGE)) notFound();

  return (
    <PageShell fullWidth>
      <FormPagePattern
        eyebrow="Club Entwicklung"
        title="Neuen Prozess erstellen"
        description="Prozess mit Verantwortlichen, Status, optionaler Freigabe und Sichtbarkeit erfassen."
        breadcrumbs={[
          { label: "Vereinsleitung", href: "/vereinsleitung" },
          { label: "Prozesse", href: "/vereinsleitung/prozesse" },
          { label: "Neuer Prozess" },
        ]}
      >
        <ClubDevelopmentFormWorkflowShell>
          <ProcessForm mode="create" />
        </ClubDevelopmentFormWorkflowShell>
      </FormPagePattern>
    </PageShell>
  );
}
