import DevelopmentPriority from "@/components/admin/club-development/DevelopmentPriority";
import { StrategyHeading } from "@/components/admin/club-development/DevelopmentGoalFields";
import DevelopmentTicket from "@/components/admin/club-development/DevelopmentTicket";
import DetailSection from "@/components/admin/club-development/SceClubDevelopmentSectionShell";
import { DetailPagePattern } from "@/components/ui/patterns";
import { formatStrategyPeriodSummary, formatStrategyDateLabel } from "@/lib/club-development/club-strategy-presentation";
import { CompletionCount, StrategyStatus } from "@/components/admin/club-development/DevelopmentTree";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import DevelopmentHistory from "@/components/admin/club-development/DevelopmentHistory";
import DevelopmentTree from "@/components/admin/club-development/DevelopmentTree";
import { goalBranches } from "@/lib/club-development/goal-branches";
import { arrange } from "@/lib/club-development/development-order";
import { goalListPayload } from "@/lib/club-development/goal-list-payload";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns/ListPagePattern";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import { filterVisibleConnectedViews, buildUebersichtHref } from "@/lib/club-development/vereinsentwicklung-connected-workspace";
import { parseOrgEinheitQuery, resolveVereinsentwicklungOrgEinheitFilter } from "@/lib/club-development/vereinsentwicklung-workspace-org-filter";
import { hasSprintManagePermission, listPlanningPhases } from "@/lib/club-development/sprints/queries";
import { loadPlannedSprintRankMap } from "@/lib/club-development/sprints/planned-sprint-rank";
import { listClubStrategies, listGoalStrategies, loadClubStrategyAuthoring } from "@/lib/club-development/club-strategy-service";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { loadStrategyOverview } from "@/lib/club-development/strategy-overview";
import { TaskStatus, InitiativeStatus } from "@prisma/client";
import DevelopmentTreeNavigation from "@/components/admin/club-development/DevelopmentTreeNavigation";
import { shouldRenderDevelopmentTree } from "@/lib/club-development/development-tree-navigation";
import DevelopmentDesk, { type Section, type Area } from "@/components/admin/club-development/DevelopmentDesk";
import StrategieUndZieleWorkspaceClient from "@/components/admin/club-development/StrategieUndZieleWorkspaceClient";
import VereinsentwicklungWorkspaceToolbar from "@/components/admin/club-development/VereinsentwicklungWorkspaceToolbar";
import { Tasks, Planning, Priorities } from "@/components/admin/club-development/DevelopmentPanels";

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

export default async function ClubEntwicklungPage({ searchParams }: PageProps) {
  const session = await getRequestAuthSession();
  if (!session?.user?.activeTenantId) redirect("/login");
  const tenantId = session.user.activeTenantId;
  const userId = session.user.effectiveUserId ?? session.user.id;
  const actor = await getActorContext(session.user, tenantId);
  const query = Object.fromEntries(Object.entries(await searchParams ?? {}).flatMap(([key,value]) =>
    typeof value === "string" ? [[key, value]] : [])) as Record<string,string>;
  const org = await resolveVereinsentwicklungOrgEinheitFilter(actor, parseOrgEinheitQuery(query));
  const permissions = actor.permissionKeys;
  const planning = hasSprintManagePermission(actor);
  const views = filterVisibleConnectedViews(permissions, planning);
  const goals = views.includes("ziele");
  const canSeeMeetings = permissions.includes(P.MEETINGS_VIEW) || permissions.includes(P.MEETINGS_MANAGE);
  const strategyId = goals ? query.strategyId?.trim() || null : null;
  const targetId = query.targetId?.trim() || undefined;
  const filters = {
    targetId, orgUnitId: org?.id, initiativeId: query.initiativeId?.trim() || undefined,
    search: query.search?.trim() || undefined,
    taskStatus: Object.values(TaskStatus).find(s => s === query.taskStatus),
    initiativeStatus: Object.values(InitiativeStatus).find(s => s === query.initiativeStatus),
  };
  // Only allow visible tabs. Retain previously opened panels for unsaved drafts.
  const available: Area[] = [];
  if (goals) available.push("ziele", "strategie");
  if (views.includes("uebersicht")) available.push("uebersicht");
  if (views.includes("aufgaben")) {
    if (permissions.includes(P.INITIATIVES_VIEW) || permissions.includes(P.INITIATIVES_MANAGE)) available.push("vorhaben");
    if (permissions.includes(P.TASKS_VIEW) || permissions.includes(P.TASKS_MANAGE)) available.push("aufgaben");
  }
  if (views.includes("umsetzungsplanung")) available.push("umsetzungsphasen");
  const requested = query.ansicht ?? (strategyId ? "strategie" : undefined);
  const initial = available.find(id => id === requested) ?? available[0];
  const retained = new Set(query.bereiche?.split(","));
  const opened = new Set(available.filter(id => id === initial || retained.has(id)));
  const tree = shouldRenderDevelopmentTree(goals, initial, query.initiativeId);
  if(tree){opened.clear();opened.add("strategie");opened.add("ziele");}
  const loadStrategyList = opened.has("ziele") || opened.has("strategie");
  const needsTargets = opened.has("ziele") || (opened.has("strategie") && !!strategyId);
  const loadBacklog = opened.has("aufgaben") || opened.has("vorhaben");
  const now = new Date();
  async function readGoals() {
    if (!needsTargets && !(targetId && goals && loadBacklog)) return { targets: [] };
    if (!org) return loadStrategyOverview(actor, undefined, { includeStrategyMetadata: false, includeTicketIndex: tree && !strategyId && permissions.includes(P.TASKS_VIEW) });
    const [{getTargets},{filterTargetsForOrgEinheit}] = await Promise.all([
      import("@/lib/targets/queries"),import("@/lib/club-development/vereinsentwicklung-leadership-dashboard"),
    ]);
    const ids = new Set(filterTargetsForOrgEinheit(await getTargets(actor), org).map(t => t.id));
    return loadStrategyOverview(actor, {ids, limit: ids.size}, { includeStrategyMetadata: false, includeTicketIndex: tree && !strategyId && permissions.includes(P.TASKS_VIEW) });
  }
  async function readDashboard(): Promise<Section | null> {
    if (!opened.has("uebersicht")) return null;
    // Start authorised reads as soon as the loader is available, even on a cold renderer import.
    const [dashboard, { default: ClubDevelopmentOverview }] = await Promise.all([
      import("@/lib/club-development/vereinsentwicklung-leadership-dashboard").then(
        ({ loadVereinsentwicklungLeadershipDashboard }) => loadVereinsentwicklungLeadershipDashboard({
          actor, orgEinheit: org, now,
          nextPlannedMeeting: canSeeMeetings
            ? import("@/lib/meetings/queries").then(m => m.getNextPlannedMeeting(actor, now))
            : null,
        }),
      ),
      import("@/components/admin/club-development/ClubDevelopmentOverview"),
    ]);
    return {
      id: "uebersicht",
      detail: dashboard.actionRows.length ? dashboard.actionRows.length + " im Fokus" : "Keine Einträge im Fokus",
      content: <ClubDevelopmentOverview dashboard={dashboard} canSeeMeetings={canSeeMeetings} />,
    };
  }
  async function readPhases() {
    if (!opened.has("umsetzungsphasen")) return null;
    const rows = await listPlanningPhases(actor);
    const planned = rows.filter(r => r.status === "PLANNED").map(r => r.id);
    const owners = [...new Set(rows.flatMap(r => r.ownerPersonId ? [r.ownerPersonId] : []))];
    const [rank, people] = await Promise.all([
      planned.length ? loadPlannedSprintRankMap(tenantId, planned) : new Map<string,number>(),
      owners.length ? prisma.person.findMany({where:{tenantId,isActive:true,id:{in:owners}},select:{id:true,imageUrl:true}}) : [],
    ]);
    const photos = new Map(people.map(p => [p.id,p.imageUrl]));
    return {
      plannedSprintRanks: Object.fromEntries(rank),
      sprints: rows.map(({id,slug,title,goal,status,owner,ownerPersonId,startsAt,endsAt}) => ({
        id,slug,title,goal,status,owner,ownerImage: ownerPersonId ? photos.get(ownerPersonId) ?? null : null,
        startsAt: startsAt?.toISOString() ?? null, endsAt: endsAt?.toISOString() ?? null,
      })),
    };
  }
  const [dashboard, strategies, goalGroups, {targets}, authoring, availableMeetings, availableDecisions,
    orgUnitOptions, tenant, snapshot, phases] = await Promise.all([
    readDashboard(),
    // Ziele displays per-goal progress from readGoals. Only a visible or
    // retained strategy panel needs the separate cross-goal task rollup.
    opened.has("strategie") ? listClubStrategies(actor, { orgUnitId: org?.id, skipDelivery: false }) : [],
    opened.has("ziele") && !opened.has("strategie") ? listGoalStrategies(actor, { orgUnitId: org?.id }) : null,
    readGoals(),
    opened.has("strategie") && strategyId ? loadClubStrategyAuthoring(actor,userId,strategyId) : null,
    opened.has("strategie") && strategyId ? import("@/lib/linking/queries").then(m=>m.getMeetingLinkOptions(actor)) : [],
    opened.has("strategie") && strategyId ? import("@/lib/linking/queries").then(m=>m.getMeetingDecisionLinkOptions(actor)) : [],
    opened.has("strategie") && userId && permissions.includes(P.TARGETS_MANAGE) ? buildTaskServiceContextForActor(userId, tenantId, { includeReferenceCode: false }).then(ctx =>
      ctx ? import("@/lib/tasks/task-org-options").then(m=>m.loadTaskOrgUnitMutationOptions(ctx)) : []) : [],
    opened.has("strategie") ? prisma.tenant.findUnique({where:{id:tenantId},select:{timezone:true}}) : null,
    loadBacklog ? import("@/lib/club-development/vorhaben-workspace").then(m=>m.loadVorhabenWorkspace(actor, filters, {
      returnToPath:buildUebersichtHref({ansicht:"aufgaben",orgEinheit:org?.id,targetId}),
    })) : null,
    readPhases(),
  ]);

  // A missing record produces an empty authoring draft. Never expose that
  // draft or load history when a bookmarked detail is no longer available.
  if (tree && strategyId && (authoring?.id !== strategyId || !strategies.some(s => s.id === strategyId))) {
    return <PageShell fullWidth>
      <DetailPagePattern title="Strategie nicht verfügbar"
        breadcrumbs={[{label:"Vereinsentwicklung",href:"/vereinsleitung/club-entwicklung"},{label:"Strategie"}]}>
        <DetailSection title="Strategie nicht gefunden">
          <p className="text-sm">Diese Strategie ist nicht mehr verfügbar oder für dich nicht sichtbar.</p>
          <a className="mt-3 inline-flex min-h-11 items-center text-sm text-[var(--sce-primary)] hover:underline" href="/vereinsleitung/club-entwicklung">← Zurück zur Übersicht</a>
        </DetailSection>
      </DetailPagePattern>
    </PageShell>;
  }

  const sections: Section[] = [];
  if (dashboard) sections.push(dashboard);
  if (loadStrategyList) {
    const focusTargetIds = [...new Set((goalGroups ?? strategies).flatMap(strategy => strategy.focusTargetIds))];
    const common = {
      permissionKeys: permissions, hasPlanningAccess: planning, strategies, targets: goalListPayload(targets), focusTargetIds,
      canManageTargets:permissions.includes(P.TARGETS_MANAGE),
      canCreateTargetTasks:permissions.includes(P.TARGETS_VIEW) && permissions.includes(P.TASKS_MANAGE),
      timeZone:tenant?.timezone ?? "Europe/Zurich",
    };
    if(tree){
      const resolver=createEffectivePermissionResolver(prisma);
      const [deleteGoals,deleteTasks]=await Promise.all([P.TARGETS_DELETE,P.TASKS_DELETE].map(permission=>
        userId && !session.user.isImpersonating ? resolver.hasTenantDeletionAuthority({userId,tenantId,permission}).catch(()=>false) : false
      ));
      const orders=await prisma.$queryRaw<{scope:string;ids:string[]}[]>`SELECT scope,ids FROM "DevelopmentOrder" WHERE "tenantId"=${tenantId}`;
      const states=new Map((await prisma.clubStrategy.findMany({where:{tenantId,id:{in:strategies.map(x=>x.id)}},select:{id:true,lifecycle:true,priority:true}})).map(x=>[x.id,x] as const));
      const order=new Map(orders.map(x=>[x.scope,x.ids]));
      const {branches,independent}=goalBranches(strategies,targets);
      const groups=arrange(branches,order.get("root")).filter(b=>!strategyId||strategyId===b.id).map(b=>{
        const s=strategies.find(row=>row.id===b.id)!;
        return {id:b.id,priority:states.get(b.id)?.priority,state:states.get(b.id)?.lifecycle??null,title:b.title,publicReference:s.publicReference,owner:s.responsibleLabel,image:s.responsibleImage,
          progress:s.goalAchievementCompletedCount+"/"+s.goalAchievementTotalCount+" Ziele",taskProgress:s.deliveryProgressCount,
          goals:arrange(b.goals,order.get("strategy:"+b.id))};
      });
      const linkedGoalIds = new Set(groups[0]?.goals.map(goal => goal.id));
      const availableGoals = strategyId && common.canManageTargets && !session.user.isImpersonating
        ? targets.filter(goal => !linkedGoalIds.has(goal.id)).map(({id,title,publicReference}) => ({id,title,publicReference}))
        : undefined;
      const hierarchy = ((!strategyId||authoring)&&<DevelopmentTree availableGoals={availableGoals} canAssign={!session.user.isImpersonating} deleteGoals={deleteGoals} deleteTasks={deleteTasks} key={strategyId??"root"} groups={groups}
          independent={strategyId?[]:arrange(independent,order.get("independent"))}
          detail={!!strategyId} org={org?.id} manage={common.canManageTargets}
          editTasks={common.canCreateTargetTasks} readTasks={permissions.includes(P.TASKS_VIEW)||common.canCreateTargetTasks}
          options={orgUnitOptions} zone={common.timeZone} storageKey={tenantId+":"+userId} focus={targetId??query.fokus}/>);
      const group = groups[0];
      if (strategyId && authoring && group) {
        const canEditStrategy = common.canManageTargets && !session.user.isImpersonating;
        return <PageShell fullWidth>
          <DetailPagePattern
            eyebrow={<DevelopmentTicket kind="Strategie" reference={group.publicReference}/>}
            title={group.title}
            heading={canEditStrategy ? <StrategyHeading key={strategyId} id={strategyId} title={group.title} storedTitle={authoring.title} /> : undefined}
            breadcrumbs={[{label:"Vereinsleitung",href:"/vereinsleitung"},{label:"Vereinsentwicklung",href:"/vereinsleitung/club-entwicklung"},{label:"Strategie"}]}
            headerActions={<a className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)]" href="/vereinsleitung/club-entwicklung">← Zurück zur Übersicht</a>}
          >
            <div className="grid min-w-0 gap-6 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]">
              <div className="min-w-0 space-y-4">
                <DetailSection title="Beschreibung">
                  <StrategieUndZieleWorkspaceClient {...common} embedded="strategie" selectedStrategyId={strategyId}
          canManageTargets={canEditStrategy} titleInHeading={canEditStrategy} authoring={authoring} availableMeetings={availableMeetings} availableDecisions={availableDecisions} orgUnitOptions={orgUnitOptions}/>
                </DetailSection>
                <DetailSection title="Ziele">{hierarchy}</DetailSection>
                <DetailSection title="Aktivität"><DevelopmentHistory tenantId={tenantId} id={strategyId} strategy/></DetailSection>
              </div>
              <aside id="record-summary" tabIndex={-1} className="scroll-mt-24 min-w-0 space-y-4 lg:border-l lg:border-[var(--border)]/60 lg:pl-5">
                <DetailSection title="Zusammenfassung">
                  <dl className="space-y-3 text-sm [&_dt]:text-[11px] [&_dt]:uppercase [&_dt]:font-semibold [&_select]:border-[var(--border)] [&_dt]:text-[var(--text-2)] [&_select]:w-full [&_select]:rounded-xl [&_select]:border [&_select]:p-3">
                    <div><dt>Status</dt><dd><StrategyStatus group={group} manage={common.canManageTargets && !session.user.isImpersonating}/></dd></div>
                    <div><dt>Priorität</dt><dd><DevelopmentPriority kind="ClubStrategy" id={group.id} label={group.title} value={group.priority} editable={common.canManageTargets && !session.user.isImpersonating}/></dd></div>
                    <div><dt>Verantwortlich</dt><dd>{authoring.responsibleLabel || "Nicht zugewiesen"}</dd></div>
                    <div><dt>Zeitraum</dt><dd>{formatStrategyPeriodSummary(authoring) || "Nicht festgelegt"}</dd></div>
                    {authoring.nextReviewAt && <div><dt>Nächste Überprüfung</dt><dd>{formatStrategyDateLabel(authoring.nextReviewAt)}</dd></div>}
                    <div><dt>Fortschritt</dt><dd className="space-y-1"><div>{group.progress}</div><CompletionCount count={group.taskProgress}/></dd></div>
                  </dl>
                </DetailSection>
              </aside>
            </div>
          </DetailPagePattern>
        </PageShell>;
      }
      return <PageShell fullWidth><ListPagePattern title="Vereinsentwicklung">
        <DevelopmentTreeNavigation available={available} canSeeMeetings={canSeeMeetings} orgUnitId={org?.id} />
        {hierarchy}
      </ListPagePattern></PageShell>;
    }
    if (opened.has("strategie")) sections.push({
      id:"strategie", detail:!strategies.length ? "Noch keine Strategie" : strategies.length+" gesamt",
      content:<StrategieUndZieleWorkspaceClient {...common} embedded="strategie" selectedStrategyId={strategyId}
        targets={authoring ? common.targets : []} authoring={authoring} availableMeetings={availableMeetings} availableDecisions={availableDecisions}
        orgUnitOptions={orgUnitOptions} />,
    });
    if (opened.has("ziele")) sections.push({
      id:"ziele", detail:targets.length+" gesamt · "+targets.filter(t=>!t.responsibleLabel).length+" nicht zugewiesen",
      content:<StrategieUndZieleWorkspaceClient {...common} embedded="ziele" goalGroups={goalGroups ?? undefined} selectedStrategyId={null}
        authoring={null} availableMeetings={[]} availableDecisions={[]} orgUnitOptions={[]} />,
    });
  }
  const target = targets.find(t => t.id === targetId);
  const filterTarget = targetId ? {id:targetId,title:target?.title ?? "Ziel"} : null;
  if (snapshot?.canViewTasks) sections.push({
    id:"aufgaben", detail:snapshot.canManageTasks ? "Bearbeiten und zuweisen" : "Aufgaben anzeigen",
    content:<Tasks key={JSON.stringify(filters)} initialFilters={filters} initialSnapshot={snapshot} initialTargetId={targetId} filterTarget={filterTarget}
      initialInitiativeId={filters.initiativeId} variant="aufgaben" />,
  });
  if (snapshot?.canViewInitiatives) sections.push({
    id:"vorhaben", detail:"Aufgaben nach Priorität",
    content:<Priorities key={targetId} initialInitiatives={[]} loadOnOpen canView canManage={snapshot.canManageInitiatives}
      initialTargetId={targetId} filterTarget={filterTarget} />,
  });
  if (phases) sections.push({
    id:"umsetzungsphasen", detail:phases.sprints.filter(s=>s.status==="PLANNED").length+" geplant · Aufgaben einplanen",
    content:<Planning {...phases} canManageSprints={planning} backlogFirst />,
  });
  for (const id of available) {
    if (!opened.has(id) && !sections.some(s => s.id === id)) sections.push({id, detail:"", content:null, deferred:true});
  }
  return (
    <PageShell fullWidth>
      <ListPagePattern title="Vereinsentwicklung">
        <VereinsentwicklungWorkspaceToolbar orgEinheitFilterLabel={org?.label}
          primaryAction={canSeeMeetings ? <Link href="/vereinsleitung/meetings" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3 text-sm font-medium hover:bg-[var(--surface-2)] focus-visible:outline-2">Sitzungen</Link> : undefined} />
        <DevelopmentDesk sections={sections} initial={initial} focusKey={query.strategyId ?? query.fokus ?? query.targetId} />
      </ListPagePattern>
    </PageShell>
  );
}
