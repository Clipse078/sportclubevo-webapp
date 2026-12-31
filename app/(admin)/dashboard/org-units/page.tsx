import { auth } from "@/auth";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { listMembershipCategories, listMembershipCategoryUsage, MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "@/lib/people/membership-category-service";
import MembershipCategoryManager from "@/components/admin/persons/MembershipCategoryManager";
import Link from "next/link";
import { OrganisationRosterPlanning, OrganisationTeamRoster } from "@/lib/org/OrganisationRosterView";
import { rosterActor } from "@/lib/org/roster-access";
import { orgSeasons,loadSeasonCounts,assignmentRows } from "@/lib/org/season-source";
import { SeasonAssignments } from "@/lib/org/SeasonAssignments";
import { activeRootedOrgUnits } from "@/lib/org/active-unit-tree";
import { seasonFor,seasonSummary } from "@/lib/org/season-summary";
import { AudiencePreview } from "@/lib/org/AudiencePreview";
import { previewActor,previewForSeason } from "@/lib/org/audience-preview";
import { reviewAccess,staffAccess } from "@/lib/org/website-review";
import { WebsiteReviewPanel } from "@/lib/org/WebsiteReviewPanel";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getOrgUnits, getArchivedOrgUnits } from "@/lib/org/queries";
import { loadOrgUnitBuilderEnrichment } from "@/lib/org/org-unit-builder-enrichment";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { prisma } from "@/lib/db/prisma";
import OrgUnitBuilderWorkspace from "@/components/admin/org/OrgUnitBuilderWorkspace";
import { ListPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";

type PageProps = { searchParams: Promise<{ view?: string; season?: string; stale?: string; from?: string; to?: string; team?: string; focusTeam?: string }> };

export default async function OrgUnitsPage({ searchParams }: PageProps) {
  await requireAnyPermission([PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE]);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();

  const { view,season,stale,from,to,team,focusTeam } = await searchParams;
  if (view === "kaderplanung") return <OrganisationRosterPlanning tenantId={tenant.id} from={from} to={to} focusTeam={typeof focusTeam === "string" && focusTeam.length <= 120 ? focusTeam : undefined} />;
  if (view === "kader") {
    if (typeof season !== "string" || typeof team !== "string" || !season || !team || season.length > 120 || team.length > 120) notFound();
    return <OrganisationTeamRoster tenantId={tenant.id} seasonId={season} teamSeasonId={team} />;
  }
  const canManage = (await resolveRequestAnyPermission([PERMISSIONS.ORG_MANAGE], tenant.id)).kind === "granted";
  const showArchived = canManage && view === "archived";

  if (view === "mitgliedschaftstypen") {
    const session = await auth();
    const user = session?.user;
    const userId = user?.id;
    const rights = userId && user.activeTenantId === tenant.id && !user.isImpersonating &&
      (!user.effectiveUserId || user.effectiveUserId === userId) && (!user.actorUserId || user.actorUserId === userId)
      ? await readFreshRecordPermissions(prisma, { tenantId: tenant.id, tenantKey: tenant.key, userId })
      : null;
    const canManageCategories = !!rights && MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS.every(permission => rights.tenant.includes(permission));
    const [categories, usage] = await Promise.all([listMembershipCategories(tenant.id),
      canManageCategories ? listMembershipCategoryUsage(tenant.id) : Promise.resolve(undefined)]);
    return <PageShell fullWidth><ListPagePattern title="Mitgliedschaftstypen"
      breadcrumbs={[{label:"Dashboard",href:"/dashboard"},{label:"Vereinsorganisation",href:"/dashboard/org-units"},{label:"Mitgliedschaftstypen"}]}>
      <MembershipCategoryManager key={JSON.stringify([tenant.id, userId, canManageCategories])} canManage={canManageCategories} initialUsage={usage} initialCategories={categories.map(row => ({
        ...row, archivedAt: row.archivedAt?.toISOString() ?? null, updatedAt: row.updatedAt.toISOString()
      }))}/>
    </ListPagePattern></PageShell>;
  }

  if(view==="website"){
    return <PageShell fullWidth><ListPagePattern title="Website & Teams" eyebrow="Vereinsorganisation"
      description="Organigramm und Teamnavigation nach Saison vorbereiten."
      breadcrumbs={[{label:"Dashboard",href:"/dashboard"},{label:"Vereinsorganisation",href:"/dashboard/org-units"},{label:"Website & Teams"}]}>
      <WebsiteReviewPanel season={typeof season==="string"?season:""} stale={stale==="1"}/>
    </ListPagePattern></PageShell>;
  }

  const [orgUnits, archivedOrgUnits, logoUrl, mayReview, staffActor, audienceActor, seasons, rosterViewer] = await Promise.all([
    getOrgUnits(tenant.id),
    canManage ? getArchivedOrgUnits(tenant.id) : Promise.resolve([]),
    getTenantClubCrestUrlCached(tenant.id),
    canManage && !showArchived ? reviewAccess(tenant.id) : Promise.resolve(false),
    canManage && !showArchived ? staffAccess(tenant.id) : Promise.resolve(false as const),
    !showArchived ? previewActor(tenant.id) : Promise.resolve(null),
    showArchived ? [] : orgSeasons(tenant.id),
    showArchived ? null : rosterActor(tenant.id),
  ]);

  const active = activeRootedOrgUnits(orgUnits);
  const parentOptions = active.map((u) => ({
    id: u.id,
    key: u.key,
    name: u.name,
    level: u.level,
    type: u.type,
  }));

  const orgUnitIds = orgUnits.map((u) => u.id);
  const selected = seasonFor(seasons,season);
  const activeIds = active.map(u=>u.id);
  const activeUnits=active.map(({id,name,parentId})=>({id,name,parentId}));
  const audienceUnits=audienceActor?activeUnits:[];
  const editorActor = mayReview && selected ? await reviewAccess(tenant.id,true) : false;
  const assignments = (editorActor || rosterViewer) && selected ? assignmentRows(tenant.id,selected.id) : undefined;
  const counts = assignments ? assignments.then(rows=>seasonSummary(activeIds,rows))
    : selected ? loadSeasonCounts(tenant.id,selected.id,activeIds) : undefined;
  const [builderEnrichment, tenantRoles,summary,teams] = await Promise.all([
    loadOrgUnitBuilderEnrichment(tenant.id, orgUnitIds, counts),
    prisma.role.findMany({
      where: { tenantId: tenant.id },
      select: { key: true, name: true },
    }),
    counts,assignments,
  ]);
  const roleKeyToName = Object.fromEntries(tenantRoles.map((r) => [r.key, r.name]));

  const structure=(
        <OrgUnitBuilderWorkspace
          key={showArchived?"archived":view==="list"?"list":view==="canvas"?"canvas":"overview"}
          staffActor={staffActor || undefined}
          initialCanvas={view==="canvas"}
          club={buildClubIdentity({ id: tenant.id, displayName: tenant.name, logoUrl })}
          initialList={view === "list" || showArchived}
          tenantId={tenant.id}
          orgUnits={orgUnits}
          builderEnrichment={builderEnrichment}
          roleKeyToName={roleKeyToName}
          archivedOrgUnits={archivedOrgUnits}
          showArchived={showArchived}
          canManage={canManage}
          parentOptions={parentOptions}
          rosterSeason={rosterViewer ? selected?.id : undefined}
          rosterTeams={rosterViewer ? teams : undefined}
        />
  );
  const workspace=audienceActor?<AudiencePreview
    key={JSON.stringify([tenant.id,audienceActor.id,selected?.id,audienceActor.canPreviewTeams,audienceUnits])}
    seasonName={audienceActor.canPreviewTeams?selected?.name:undefined}
    units={audienceUnits}
    preview={previewForSeason.bind(null,tenant.id,audienceActor.id,selected?.id??"")}>
    {structure}
  </AudiencePreview>:structure;
  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Organisation"
        title="Vereinsorganisation"
        description="Organisationseinheiten, Teams und Verantwortlichkeiten im Verein übersichtlich verwalten."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Organisation" },
        ]}
      >
        <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
          <Link href="/dashboard/org-units?view=mitgliedschaftstypen" className="fca-button-secondary min-h-11">Mitgliedschaftstypen</Link>
          {selected&&summary&&<>
            {seasons.length>1?<form id="org-season-picker" className="flex max-w-full items-center gap-2" method="get">
              <select name="season" aria-label="Teamsaison" className="min-h-11 min-w-0 rounded-xl border px-3" defaultValue={selected.id}>
                {seasons.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button className="fca-button-secondary min-h-11">Anzeigen</button>
            </form>:<strong className="[overflow-wrap:anywhere]">{selected.name}</strong>}
            <span>{summary.assigned} {summary.assigned===1?"Team zugeordnet":"Teams zugeordnet"}</span>
            {summary.conflicts>0&&<span className="rounded-lg bg-[var(--sce-warning-light)] px-3 py-2 text-[var(--sce-warning)]">
              {summary.conflicts} ohne eindeutige Haupteinheit
            </span>}
          </>}
          {rosterViewer&&<Link href="/dashboard/org-units?view=kaderplanung"
            className="fca-button-secondary min-h-11">Kaderplanung</Link>}
          {mayReview&&<Link href={"/dashboard/org-units?view=website"+(selected?"&season="+encodeURIComponent(selected.id):"")}
            className="fca-button-secondary ml-auto min-h-11">Website & Teams</Link>}
        </div>
        {editorActor&&selected&&teams&&teams.length>0?
          <SeasonAssignments tenant={tenant.id} actor={editorActor} season={selected.id} teams={teams} units={activeUnits}>
            {workspace}
          </SeasonAssignments>:workspace}
      </ListPagePattern>
    </PageShell>
  );
}
