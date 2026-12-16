import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import InitiativeForm from "@/components/admin/initiatives/InitiativeForm";
import { ClubDevelopmentFormWorkflowShell } from "@/components/sce/club-development/ClubDevelopmentFormWorkflowShell";
import { PageShell } from "@/components/ui/page";
import { FormPagePattern } from "@/components/ui/patterns";

export default async function NewInitiativePage() {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  return (
    <PageShell fullWidth>
      <FormPagePattern
        eyebrow="Aufgabe"
        title="Neue Aufgabe erstellen"
        description="Aufgabe mit Verantwortlichen, Status, optionaler Freigabe und Sichtbarkeit erfassen."
        breadcrumbs={[
          { label: "Vereinsleitung", href: "/vereinsleitung" },
          { label: "Aufgaben", href: "/vereinsleitung/initiativen" },
          { label: "Neue Aufgabe" },
        ]}
      >
        <ClubDevelopmentFormWorkflowShell>
          <InitiativeForm mode="create" layout="composer" />
        </ClubDevelopmentFormWorkflowShell>
      </FormPagePattern>
    </PageShell>
  );
}
