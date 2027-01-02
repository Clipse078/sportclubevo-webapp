import type { SceActivityCreateMenuProps } from "@/components/sce/activity-create/SceActivityCreateMenu";
import type { PlanningHubUrlState } from "@/lib/planning-hub/planner-url";
import { loadSceActivityCreateSurfaceBundle } from "./load-activity-create-surface-bundle.server";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { sceActivityCreatePermissionsHasAny, type SceActivityCreatePermissions } from "./activity-create-permissions";
import { currentPlanningRights, planningEntry } from "./planning-entry-membership.server";

type BuildMenuPropsArgs = {
  tenantId: string;
  userId: string;
  timeZone: string;
  tenantClubName: string;
  tenantLogoUrl: string | null;
  permissions: SceActivityCreatePermissions;
  plannerUrlState?: PlanningHubUrlState;
  reconcilePlanningHub?: boolean;
};

function allowed(requested: SceActivityCreatePermissions, rights: ReadonlySet<string>) {
  const events = rights.has(PERMISSIONS.EVENTS_MANAGE);
  return {
    training: requested.training && rights.has(PERMISSIONS.TRAININGS_MANAGE),
    match: requested.match && events,
    tournament: requested.tournament && events,
    veranstaltung: requested.veranstaltung && events,
  };
}

/** Server-side bundle for passing into `SceActivityCreateMenu`. */
export async function buildSceActivityCreateMenuProps(
  args: BuildMenuPropsArgs,
): Promise<Pick<
  SceActivityCreateMenuProps,
  | "permissions"
  | "trainingComposer"
  | "matchComposer"
  | "tournamentComposer"
  | "clubEventComposer"
  | "plannerUrlState"
  | "reconcilePlanningHub"
>> {
  const denied = {
    permissions: allowed(args.permissions, new Set<string>()),
    trainingComposer: null, matchComposer: null, tournamentComposer: null, clubEventComposer: null,
    plannerUrlState: args.plannerUrlState, reconcilePlanningHub: args.reconcilePlanningHub ?? false,
  };
  if (!sceActivityCreatePermissionsHasAny(args.permissions)) return denied;
  const session = await getRequestAuthSession();
  const entry = await planningEntry(session, args.tenantId);
  if (!session || !entry || entry.userId !== args.userId) return denied;
  const { platform, tenant } = await getRequestEffectivePermissions(entry.userId, entry.tenantId);
  const requested = allowed(args.permissions, new Set([...platform, ...tenant]));
  if (!sceActivityCreatePermissionsHasAny(requested)) return denied;
  const bundle = await loadSceActivityCreateSurfaceBundle({ ...args, permissions: requested, validatedSession: session });

  // Never serialize a hidden or revoked composer into the client payload.
  const permissions = allowed(requested, await currentPlanningRights(entry));
  return {
    permissions,
    trainingComposer: permissions.training ? bundle.trainingComposer : null,
    matchComposer: permissions.match ? bundle.matchComposer : null,
    tournamentComposer: permissions.tournament ? bundle.tournamentComposer : null,
    clubEventComposer: permissions.veranstaltung ? bundle.clubEventComposer : null,
    plannerUrlState: args.plannerUrlState,
    reconcilePlanningHub: args.reconcilePlanningHub ?? false,
  };
}
