import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { notFound, redirect } from "next/navigation";
import VereinsleitungDashboard from "@/components/admin/vereinsleitung/VereinsleitungDashboard";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { getTargetOverviewCards } from "@/lib/targets/queries";
import { getMeetingCards } from "@/lib/meetings/queries";
import { getInitiatives } from "@/lib/initiatives/queries";
import {
  getBoardOverviewAccess,
  getPendingApprovals,
  getStaleTargets,
  getTemplateDrafts,
  getOverdueActions,
} from "@/lib/dashboard/governance-overview";
import type { KpiItem } from "@/components/admin/vereinsleitung/VereinsleitungKpiCard";
export default async function VereinsleitungPage() {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const tenantId = session.user.activeTenantId;
  if (!tenantId) notFound();
  const userId = session.user.effectiveUserId ?? session.user.id;
  const actor = await getActorContext({ id: userId, roleKeys: [], permissionKeys: [] }, tenantId);
  if (actor.userId !== userId || actor.tenantId !== tenantId) notFound();
  const access = getBoardOverviewAccess(actor);

  const [targets, meetings, initiatives, pendingApprovals, staleTargets, templateDrafts, overdueActions] = await Promise.all([
    getTargetOverviewCards(actor),
    getMeetingCards(actor),
    getInitiatives(actor, "overview"),
    getPendingApprovals(actor),
    getStaleTargets(actor),
    getTemplateDrafts(actor),
    getOverdueActions(actor),
  ]);

  const kpis: KpiItem[] = [];
  if (access.targets) {
    kpis.push({
      label: "Aktive Ziele",
      value: targets.filter(({ status }) => status === "ACTIVE").length,
      note: "Sichtbare Ziele mit Status Aktiv",
      trend: "neutral",
      href: "/vereinsleitung/targets",
    });
  }
  if (access.meetings) {
    kpis.push(
      {
        label: "Geplante Sitzungen",
        value: meetings.filter(({ status }) => status === "PLANNED").length,
        note: "Sichtbare Sitzungen mit Status Geplant",
        trend: "neutral",
        href: "/vereinsleitung/meetings",
      },
      {
        label: "Überfällige Massnahmen",
        value: overdueActions.length,
        note: "Offene Massnahmen aus sichtbaren Sitzungen mit abgelaufenem Datum",
        trend: overdueActions.length ? "alert" : "neutral",
        href: "/vereinsleitung/meetings",
      },
    );
  }

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Vereinsleitung"
        title="Übersicht"
        description="Aktuelle Ziele, Sitzungen und ausstehende Prüfungen."
        breadcrumbs={[{ label: "Vereinsleitung" }]}
      >
        <VereinsleitungDashboard
          targets={targets.slice(0, 3)}
          meetings={meetings.slice(0, 3)}
          initiatives={initiatives}
          kpis={kpis}
          access={access}
          governance={{ pendingApprovals, staleTargets, templateDrafts, overdueActions }}
        />
      </ListPagePattern>
    </PageShell>
  );
}
