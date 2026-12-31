import { ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import {
  listAllFocusTargetIds,
  listClubStrategies,
  loadClubStrategyAuthoring,
} from "@/lib/club-development/club-strategy-service";
import { prisma } from "@/lib/db/prisma";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { loadTaskOrgUnitMutationOptions } from "@/lib/tasks/task-org-options";
import { getMeetingDecisionLinkOptions, getMeetingLinkOptions } from "@/lib/linking/queries";
import { loadStrategyOverview } from "@/lib/club-development/strategy-overview";
import {
  connectedWorkspacePageMeta,
  resolveConnectedViewFromStrategieUndZieleAnsicht,
} from "@/lib/club-development/vereinsentwicklung-workspace-page-meta";
import {
  parseOrgEinheitQuery,
  resolveVereinsentwicklungOrgEinheitFilter,
} from "@/lib/club-development/vereinsentwicklung-workspace-org-filter";
import StrategieUndZieleWorkspaceClient from "@/components/admin/club-development/StrategieUndZieleWorkspaceClient";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { hasSprintManagePermission } from "@/lib/club-development/sprints/queries";

type PageProps = {
  searchParams?: Promise<Record<string, string | undefined>>;
};

export default async function StrategieUndZielePage({ searchParams }: PageProps) {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const query = (await searchParams) ?? {};
  if (["strategie","ziele"].includes(query.ansicht ?? "")) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === "string") params.set(key, value);
    }
    redirect("/vereinsleitung/club-entwicklung?" + params.toString());
  }
  const actor = await getActorContext(session.user, session.user?.activeTenantId ?? undefined);
  const actorUserId = session.user.effectiveUserId ?? session.user.id;
  const connectedView = resolveConnectedViewFromStrategieUndZieleAnsicht(query.ansicht);
  const pageMeta = connectedWorkspacePageMeta(connectedView);
  const orgEinheitFilter = await resolveVereinsentwicklungOrgEinheitFilter(
    actor,
    parseOrgEinheitQuery(query),
  );
  const selectedStrategyId = connectedView === "ziele" ? null : query.strategyId?.trim() || null;

  const options =
    connectedView !== "ziele" && actor.tenantId && actorUserId
      ? buildTaskServiceContextForActor(actorUserId, actor.tenantId).then(ctx => ctx ? loadTaskOrgUnitMutationOptions(ctx) : [])
      : [];

  const [authoring, { targets }, availableMeetings, availableDecisions, allFocusTargetIds, orgUnitOptions, strategies, tenantRow] =
    await Promise.all([
      selectedStrategyId
        ? loadClubStrategyAuthoring(actor, actorUserId, selectedStrategyId, ownAccountMembershipScope(session.user))
        : Promise.resolve(null),
      selectedStrategyId || connectedView === "ziele" ? loadStrategyOverview(actor) : { targets: [] },
      selectedStrategyId ? getMeetingLinkOptions(actor) : [],
      selectedStrategyId ? getMeetingDecisionLinkOptions(actor) : [],
      connectedView === "ziele" ? listAllFocusTargetIds(actor) : [],
      options,
      listClubStrategies(actor, { orgUnitId: orgEinheitFilter?.id, skipDelivery: connectedView === "ziele" }),
      actor.tenantId ? prisma.tenant.findUnique({
        where: { id: actor.tenantId }, select: { timezone: true },
      }) : null,
    ]);
  const timeZone = tenantRow?.timezone ?? "Europe/Zurich";

  const canManageTargets = actor.permissionKeys.includes(PERMISSIONS.TARGETS_MANAGE);
  const canCreateTargetTasks =
    actor.permissionKeys.includes(PERMISSIONS.TARGETS_VIEW) &&
    actor.permissionKeys.includes(PERMISSIONS.TASKS_MANAGE);
  const focusTargetIds =
    connectedView === "ziele"
      ? allFocusTargetIds
      : (authoring?.focusTargets.map((row) => row.target.id) ?? []);

  return (
    <PageShell fullWidth>
      <ListPagePattern
        title={pageMeta.title}
        isEmpty={false}
      >
        <StrategieUndZieleWorkspaceClient
          permissionKeys={actor.permissionKeys}
          hasPlanningAccess={hasSprintManagePermission(actor)}
          orgEinheitFilterLabel={orgEinheitFilter?.label ?? null}
          strategies={strategies}
          selectedStrategyId={selectedStrategyId}
          authoring={authoring}
          canManageTargets={canManageTargets}
          canCreateTargetTasks={canCreateTargetTasks}
          targets={targets}
          focusTargetIds={focusTargetIds}
          availableMeetings={availableMeetings}
          availableDecisions={availableDecisions}
          orgUnitOptions={orgUnitOptions}
          timeZone={timeZone}
        />
      </ListPagePattern>
    </PageShell>
  );
}