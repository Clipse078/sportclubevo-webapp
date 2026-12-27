import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { notFound, redirect } from "next/navigation";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { getClubDevelopmentProcesses } from "@/lib/club-development/process-queries";
import CreateProcessTrigger from "@/components/admin/club-development/CreateProcessTrigger";
import VereinsleitungProzesseList from "@/components/admin/club-development/VereinsleitungProzesseList";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";

export default async function ProzessePage() {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const tenantId = session.user.activeTenantId;
  if (!tenantId) notFound();
  const actor = await getActorContext(session.user, tenantId);
  if (actor.tenantId !== tenantId) notFound();
  const canManage = actor.permissionKeys.includes(PERMISSIONS.INITIATIVES_MANAGE);
  if (!canManage && !actor.permissionKeys.includes(PERMISSIONS.INITIATIVES_VIEW)) notFound();
  const processes = await getClubDevelopmentProcesses(actor);

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Club Entwicklung"
        title="Prozesse"
        description="Vereinsprozesse und Richtlinien mit Verantwortlichen, Status, Sichtbarkeit und optionaler Freigabe."
        breadcrumbs={[
          { label: "Vereinsleitung", href: "/vereinsleitung" },
          { label: "Vereinsentwicklung", href: "/vereinsleitung/club-entwicklung" },
          { label: "Prozesse" },
        ]}
        headerActions={canManage ? <CreateProcessTrigger /> : undefined}
        isEmpty={processes.length === 0}
        emptyIcon={<ProductDomainSceIcon name="workflow" size={32} />}
        emptyHeading="Keine Prozesse"
        emptyDescription={canManage
          ? "Erstelle einen Prozess mit Titel, Verantwortlichen und optionaler Freigabe."
          : "Für dich sind noch keine Prozesse sichtbar."}
      >
        <VereinsleitungProzesseList
          canManage={canManage}
          processes={processes.map((process) => ({
            id: process.id,
            slug: process.slug,
            title: process.title,
            summary: process.summary,
            owner: process.owner,
            status: process.status,
            approvalRequired: process.approvalRequired,
            approvalStatus: process.approvalStatus,
            visibilityScope: process.visibilityScope,
          }))}
        />
      </ListPagePattern>
    </PageShell>
  );
}
