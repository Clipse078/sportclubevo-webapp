import { parseVorhabenUmsetzungView } from "@/lib/club-development/vereinsentwicklung-workspace-routing";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import type { InitiativeStatus, TaskStatus } from "@prisma/client";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { loadInitiativeDeliveryProgressPercentByIds } from "@/lib/club-development/initiative-delivery-progress";
import { loadVorhabenWorkspace } from "@/lib/club-development/vorhaben-workspace";
import { listInitiativeBacklog } from "@/lib/club-development/initiative-backlog";
import { loadNextOpenMilestoneByInitiativeIds } from "@/lib/club-development/initiative-workspace-summaries";
import {
  hasSprintManagePermission,
  listPlanningPhases,
} from "@/lib/club-development/sprints/queries";
import { loadPlannedSprintRankMap } from "@/lib/club-development/sprints/planned-sprint-rank";
import VorhabenUndUmsetzungWorkspaceClient from "@/components/admin/club-development/VorhabenUndUmsetzungWorkspaceClient";
import { CD_WORKSPACE_PRIORITAETEN_QUERY } from "@/lib/club-development/vereinsentwicklung-workspace-routing";
import {
  connectedWorkspacePageMeta,
  CD_CONNECTED_WORKSPACE_EYEBROW,
  resolveConnectedViewFromVorhabenUndUmsetzungAnsicht,
} from "@/lib/club-development/vereinsentwicklung-workspace-page-meta";
import {
  parseOrgEinheitQuery,
  resolveVereinsentwicklungOrgEinheitFilter,
} from "@/lib/club-development/vereinsentwicklung-workspace-org-filter";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";

type PageProps = {
  searchParams?: Promise<{
    ansicht?: string;
    targetId?: string;
    initiativeId?: string;
    search?: string;
    initiativeStatus?: string;
    taskStatus?: string;
    returnTo?: string;
    prioritaeten?: string;
    orgEinheit?: string;
  }>;
};

function parseInitiativeStatus(raw: string | undefined): InitiativeStatus | undefined {
  if (!raw) return undefined;
  const values = new Set([
    "PLANNED",
    "IN_PROGRESS",
    "ON_TRACK",
    "ON_HOLD",
    "COMPLETED",
    "CANCELLED",
  ]);
  return values.has(raw) ? (raw as InitiativeStatus) : undefined;
}

function parseTaskStatus(raw: string | undefined): TaskStatus | undefined {
  if (!raw) return undefined;
  const values = new Set(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"]);
  return values.has(raw) ? (raw as TaskStatus) : undefined;
}

export default async function VorhabenUndUmsetzungPage({ searchParams }: PageProps) {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const query = (await searchParams) ?? {};
  if (["aufgaben","umsetzungsphasen"].includes(query.ansicht ?? "")) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === "string") params.set(key, value);
    }
    redirect("/vereinsleitung/club-entwicklung?" + params.toString());
  }
  const actor = await getActorContext(session.user, session.user?.activeTenantId ?? undefined);
  const connectedView = resolveConnectedViewFromVorhabenUndUmsetzungAnsicht(query.ansicht);
  const pageMeta = connectedWorkspacePageMeta(connectedView);
  const orgEinheitFilter = await resolveVereinsentwicklungOrgEinheitFilter(
    actor,
    parseOrgEinheitQuery(query),
  );

  const filters = {
    search: query.search?.trim() || undefined,
    initiativeId: query.initiativeId?.trim() || undefined,
    targetId: query.targetId?.trim() || undefined,
    orgUnitId: orgEinheitFilter?.id,
    initiativeStatus: parseInitiativeStatus(query.initiativeStatus),
    taskStatus: parseTaskStatus(query.taskStatus),
  };

  const backlogTargetId = query.targetId?.trim() || undefined;
  const showPrioritaetenDefault = query[CD_WORKSPACE_PRIORITAETEN_QUERY] === "1";

  const view = parseVorhabenUmsetzungView(query.ansicht);
  const planning = view === "umsetzungsphasen";
  const [snapshot, initiatives, sprints] = await Promise.all([
    planning ? null : loadVorhabenWorkspace(actor, filters, {
      returnToPath: query.returnTo?.trim() || "/vereinsleitung/vorhaben-und-umsetzung",
    }),
    view === "vorhaben" && showPrioritaetenDefault ? listInitiativeBacklog(actor, { targetId: backlogTargetId }) : [],
    planning ? listPlanningPhases(actor) : [],
  ]);

  const canManageInitiatives = actor.permissionKeys.includes(PERMISSIONS.INITIATIVES_MANAGE);
  const canViewInitiatives =
    canManageInitiatives || actor.permissionKeys.includes(PERMISSIONS.INITIATIVES_VIEW);

  const ids = initiatives.map(row => row.id);
  const [nextMilestoneById, deliveryProgressById] = await Promise.all([
    actor.tenantId && ids.length ? loadNextOpenMilestoneByInitiativeIds(actor.tenantId, ids) : new Map(),
    actor.tenantId && ids.length ? loadInitiativeDeliveryProgressPercentByIds(actor.tenantId, ids) : new Map<string, number>(),
  ]);

  const initialInitiatives = initiatives.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    status: row.status,
    owner: row.owner,
    expectedOutcome: row.expectedOutcome,
    backlogPriority: row.backlogPriority,
    disposition: row.disposition,
    dueDate: row.dueDate?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    deliveryProgressPercent: deliveryProgressById.get(row.id) ?? 0,
    nextMilestone: nextMilestoneById.get(row.id) ?? null,
  }));

  const filterTarget =
    !planning && backlogTargetId && actor.tenantId
      ? await prisma.target.findFirst({
          where: { id: backlogTargetId, tenantId: actor.tenantId },
          select: { id: true, title: true },
        })
      : null;

  const plannedIds = sprints.filter((s) => s.status === "PLANNED").map((s) => s.id);
  const ownerIds = [...new Set(sprints.flatMap(s => s.ownerPersonId ? [s.ownerPersonId] : []))];
  const [plannedRankMap, portraits] = await Promise.all([
    actor.tenantId && plannedIds.length > 0
      ? loadPlannedSprintRankMap(actor.tenantId, plannedIds)
      : new Map<string, number>(),
    actor.tenantId && ownerIds.length
      ? prisma.person.findMany({
          where: { tenantId: actor.tenantId, isActive: true, id: { in: ownerIds } },
          select: { id: true, imageUrl: true },
        })
      : [],
  ]);
  const photos = new Map(portraits.map(p => [p.id, p.imageUrl]));
  const plannedSprintRanks = Object.fromEntries(plannedRankMap);

  const sprintItems = sprints.map((sprint) => ({
    id: sprint.id,
    slug: sprint.slug,
    title: sprint.title,
    goal: sprint.goal,
    status: sprint.status,
    owner: sprint.owner,
    ownerImage: sprint.ownerPersonId ? photos.get(sprint.ownerPersonId) ?? null : null,
    startsAt: sprint.startsAt?.toISOString() ?? null,
    endsAt: sprint.endsAt?.toISOString() ?? null,
  }));

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow={CD_CONNECTED_WORKSPACE_EYEBROW}
        title={pageMeta.title}
        description={pageMeta.description}
        breadcrumbs={pageMeta.breadcrumbs}
        emptyIcon={<ProductDomainSceIcon name="initiative" size={32} />}
      >
        <VorhabenUndUmsetzungWorkspaceClient
          permissionKeys={actor.permissionKeys}
          hasPlanningAccess={hasSprintManagePermission(actor)}
          orgEinheitFilterLabel={orgEinheitFilter?.label ?? null}
          snapshot={snapshot}
          initialTargetId={filters.targetId ?? null}
          initialInitiativeId={filters.initiativeId ?? null}
          backlogInitiatives={initialInitiatives}
          backlogCanManage={canManageInitiatives}
          backlogCanView={canViewInitiatives}
          backlogTargetId={backlogTargetId ?? null}
          filterTarget={filterTarget}
          sprints={sprintItems}
          canManageSprints={hasSprintManagePermission(actor)}
          plannedSprintRanks={plannedSprintRanks}
          showPrioritaetenDefault={showPrioritaetenDefault}
        />
      </ListPagePattern>
    </PageShell>
  );
}