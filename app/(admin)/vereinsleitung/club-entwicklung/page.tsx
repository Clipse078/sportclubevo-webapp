import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import ClubDevelopmentOverviewPageClient from "@/components/admin/club-development/ClubDevelopmentOverviewPageClient";
import { hasSprintManagePermission } from "@/lib/club-development/sprints/queries";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { filterUpcomingMeetings } from "@/lib/club-development/overview-helpers";
import { loadVereinsentwicklungOverviewPreview } from "@/lib/club-development/vereinsentwicklung-overview-preview";
import { getMeetings } from "@/lib/meetings/queries";
import { getTargets } from "@/lib/targets/queries";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import {
  parseOrgEinheitQuery,
  resolveVereinsentwicklungOrgEinheitFilter,
} from "@/lib/club-development/vereinsentwicklung-workspace-org-filter";
import { loadVereinsentwicklungLeadershipDashboard } from "@/lib/club-development/vereinsentwicklung-leadership-dashboard";
import { CD_WORKSPACE_ORG_UNIT_QUERY } from "@/lib/club-development/vereinsentwicklung-connected-workspace";

type PageProps = {
  searchParams?: Promise<Record<string, string | undefined>>;
};

export default async function ClubEntwicklungPage({ searchParams }: PageProps) {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const tenantId = session.user.activeTenantId;
  if (!tenantId) redirect("/login");

  const query = (await searchParams) ?? {};
  const actor = await getActorContext(session.user, tenantId);
  const orgEinheitFilter = await resolveVereinsentwicklungOrgEinheitFilter(
    actor,
    parseOrgEinheitQuery(query),
  );
  const now = new Date();

  const [dashboard, overviewPreview] = await Promise.all([
    getMeetings(actor).then(meetings=>loadVereinsentwicklungLeadershipDashboard({
      actor,
      upcomingMeetings:filterUpcomingMeetings(meetings,now),
      orgEinheit:orgEinheitFilter,
      now,
    })),
    (orgEinheitFilter ? getTargets(actor) : Promise.resolve([])).then(targetsForOrgScope=>
      loadVereinsentwicklungOverviewPreview({actor,orgEinheit:orgEinheitFilter,targetsForOrgScope})),
  ]);

  const orgEinheitQuery: Record<string, string> = orgEinheitFilter
    ? { [CD_WORKSPACE_ORG_UNIT_QUERY]: orgEinheitFilter.id }
    : {};

  return (
    <PageShell fullWidth>
      <ListPagePattern title="Vereinsentwicklung">
        <ClubDevelopmentOverviewPageClient
          permissionKeys={actor.permissionKeys}
          hasPlanningAccess={hasSprintManagePermission(actor)}
          orgEinheitFilterLabel={orgEinheitFilter?.label ?? null}
          orgEinheitQuery={orgEinheitQuery}
          dashboard={dashboard}
          overviewPreview={overviewPreview}
        />
      </ListPagePattern>
    </PageShell>
  );
}