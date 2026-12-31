import ArchiveHistory from "@/components/admin/club-development/ArchiveHistory";
import { journal } from "@/lib/club-development/journal";
import DevelopmentSummaryFields from "@/components/admin/club-development/DevelopmentSummaryFields";
import { resolveTargetCreatorDisplayName } from "@/lib/club-development/target-creator-display";
import {loadVisibleTaskRows} from "@/lib/club-development/target-connected-tasks";
import DevelopmentDetail, { developmentHeader } from "@/components/admin/club-development/DevelopmentDetail";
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
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns/ListPagePattern";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import { filterVisibleConnectedViews } from "@/lib/club-development/vereinsentwicklung-connected-workspace";
import { parseOrgEinheitQuery, resolveVereinsentwicklungOrgEinheitFilter } from "@/lib/club-development/vereinsentwicklung-workspace-org-filter";
import { hasSprintManagePermission } from "@/lib/club-development/sprints/queries";
import { ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { listClubStrategies, loadClubStrategyAuthoring } from "@/lib/club-development/club-strategy-service";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { loadStrategyOverview } from "@/lib/club-development/strategy-overview";
import StrategieUndZieleWorkspaceClient from "@/components/admin/club-development/StrategieUndZieleWorkspaceClient";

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
  if (query.ansicht || query.bereiche || query.initiativeId) {
    const params = new URLSearchParams();
    if (org) params.set("orgEinheit", org.id);
    for (const key of ["strategyId","targetId","fokus"]) {
      if (query[key]) params.set(key, query[key]);
    }
    redirect("/vereinsleitung/club-entwicklung" + (params.size ? "?" + params.toString() : ""));
  }
  if (!goals) return <PageShell fullWidth><ListPagePattern title="Vereinsentwicklung"><p>Keine Berechtigung für Strategie und Ziele.</p></ListPagePattern></PageShell>;
  const strategyId = goals ? query.strategyId?.trim() || null : null;
  const targetId = query.targetId?.trim() || undefined;
  async function readGoals() {
    if (!org) return loadStrategyOverview(actor, undefined, { includeStrategyMetadata: false, includeTicketIndex: (permissions.includes(P.TASKS_VIEW) || permissions.includes(P.TASKS_MANAGE)) });
    const [{getTargets},{filterTargetsForOrgEinheit}] = await Promise.all([
      import("@/lib/targets/queries"),import("@/lib/club-development/vereinsentwicklung-leadership-dashboard"),
    ]);
    const ids = new Set(filterTargetsForOrgEinheit(await getTargets(actor), org).map(t => t.id));
    return loadStrategyOverview(actor, {ids, limit: ids.size}, { includeStrategyMetadata: false, includeTicketIndex: (permissions.includes(P.TASKS_VIEW) || permissions.includes(P.TASKS_MANAGE)) });
  }
  const [strategies, {targets}, authoring, orgUnitOptions, tenant] = await Promise.all([
    listClubStrategies(actor, { orgUnitId: org?.id, skipDelivery: false }),
    readGoals(),
    strategyId ? loadClubStrategyAuthoring(actor,userId,strategyId,ownAccountMembershipScope(session.user)) : null,
    userId && permissions.includes(P.TARGETS_MANAGE) ? buildTaskServiceContextForActor(userId, tenantId, { includeReferenceCode: false }).then(ctx =>
      ctx ? import("@/lib/tasks/task-org-options").then(m=>m.loadTaskOrgUnitMutationOptions(ctx)) : []) : [],
    prisma.tenant.findUnique({where:{id:tenantId},select:{timezone:true}}),
  ]);
  if (strategyId && (authoring?.id !== strategyId || !strategies.some(s => s.id === strategyId))) {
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

    const focusTargetIds = [...new Set(strategies.flatMap(strategy => strategy.focusTargetIds))];
    const common = {
      permissionKeys: permissions, hasPlanningAccess: planning, strategies, targets: goalListPayload(targets), focusTargetIds,
      canManageTargets:permissions.includes(P.TARGETS_MANAGE),
      canCreateTargetTasks:permissions.includes(P.TARGETS_VIEW) && permissions.includes(P.TASKS_MANAGE),
      timeZone:tenant?.timezone ?? "Europe/Zurich",
    };
      const resolver=createEffectivePermissionResolver(prisma);
      const [deleteGoals,deleteTasks]=await Promise.all([P.TARGETS_DELETE,P.TASKS_DELETE].map(permission=>
        userId && !session.user.isImpersonating ? resolver.hasTenantDeletionAuthority({userId,tenantId,permission}).catch(()=>false) : false
      ));
      const orders=await prisma.$queryRaw<{scope:string;ids:string[]}[]>`SELECT scope,ids FROM "DevelopmentOrder" WHERE "tenantId"=${tenantId}`;
      const states=new Map((await prisma.clubStrategy.findMany({where:{tenantId,id:{in:strategies.map(x=>x.id)}},select:{id:true,lifecycle:true,priority:true,title:true}})).map(x=>[x.id,x] as const));
      const order=new Map(orders.map(x=>[x.scope,x.ids]));
      const {branches,independent}=goalBranches(strategies,targets);
      const groups=arrange(branches,order.get("root")).filter(b=>!strategyId||strategyId===b.id).map(b=>{
        const s=strategies.find(row=>row.id===b.id)!;
        return {id:b.id,storedTitle:states.get(b.id)?.title??null,priority:states.get(b.id)?.priority,state:states.get(b.id)?.lifecycle??null,title:b.title,publicReference:s.publicReference,owner:s.responsibleLabel,image:s.responsibleImage,resolvedOwner:s.resolvedOwner,
          goalProgress:{completed:s.goalAchievementCompletedCount,total:s.goalAchievementTotalCount},progress:s.goalAchievementCompletedCount+"/"+s.goalAchievementTotalCount+" Ziele",taskProgress:s.deliveryProgressCount,
          goals:arrange(b.goals,order.get("strategy:"+b.id))};
      });
      const linkedGoalIds = new Set(groups[0]?.goals.map(goal => goal.id));
      const availableGoals = strategyId && common.canManageTargets && !session.user.isImpersonating
        ? targets.filter(goal => !linkedGoalIds.has(goal.id)).map(({id,title,publicReference}) => ({id,title,publicReference}))
        : undefined;
      const visibleGoals = [...new Map([...groups.flatMap(b=>b.goals),...(strategyId?[]:independent)].map(g=>[g.id,g])).values()];
      const taskBacklog = new Set(permissions.includes(P.TASKS_VIEW)||common.canCreateTargetTasks?order.get("backlog:Task"):[]);
      const finished = await prisma.task.findMany({
        where:{tenantId,contextType:"TARGET",status:"DONE",id:{in:[...new Set(visibleGoals.flatMap(g=>g.indexedTaskIds??[]))]}},
        select:{id:true},
      });
      const archivedTasks = await loadVisibleTaskRows(actor,finished.map(t=>t.id),"/vereinsleitung/club-entwicklung");
      const parkedTasks = [...new Set(visibleGoals.flatMap(g=>g.indexedTaskIds??[]))].filter(id=>taskBacklog.has(id));
      const visibleKeys = new Set([
        ...groups.map(b=>"ClubStrategy:"+b.id), ...visibleGoals.map(g=>"Target:"+g.id),
        ...parkedTasks.map(id=>"Task:"+id)
      ]);
      const backlog = {
        strategies: groups.filter(b=>order.get("backlog:ClubStrategy")?.includes(b.id)).map(b=>b.id),
        goals: visibleGoals.filter(g=>order.get("backlog:Target")?.includes(g.id)).map(g=>g.id),
        tasks: await loadVisibleTaskRows(actor,parkedTasks,"/vereinsleitung/club-entwicklung"),
        order: (order.get("backlog:rank")??[]).filter(key=>visibleKeys.has(key)),
      };
      const hierarchy = ((!strategyId||authoring)&&<DevelopmentTree archivedTasks={archivedTasks} backlog={backlog} availableGoals={availableGoals} canAssign={!session.user.isImpersonating} deleteGoals={deleteGoals} deleteTasks={deleteTasks} key={strategyId??"root"} groups={groups}
          independent={strategyId?[]:arrange(independent,order.get("independent"))}
          detail={!!strategyId} org={org?.id} manage={common.canManageTargets}
          editTasks={common.canCreateTargetTasks} readTasks={permissions.includes(P.TASKS_VIEW)||common.canCreateTargetTasks}
          options={orgUnitOptions} zone={common.timeZone} storageKey={tenantId+":"+userId} focus={targetId??query.fokus}/>);
      const group = groups[0];
      if (strategyId && authoring && group) {
        const record = await prisma.clubStrategy.findFirstOrThrow({
          where: { tenantId, id: strategyId },
          select: { createdAt: true, updatedAt: true, createdByUserId: true, scopeType: true,
            orgUnitAssignments: { select: { orgUnit: { select: { name: true } } } } },
        });
        const creator = record.createdByUserId ? await resolveTargetCreatorDisplayName(tenantId, record.createdByUserId) : null;
        const locked = group.state==="Abgeschlossen";
        const canEditStrategy = !locked && common.canManageTargets && !session.user.isImpersonating;
        return <PageShell fullWidth>
          <DetailPagePattern {...developmentHeader("Strategie", org?.id)}
            eyebrow={<DevelopmentTicket kind="Strategie" reference={group.publicReference}/>}
            title={group.title}
            heading={canEditStrategy ? <StrategyHeading key={strategyId} id={strategyId} title={group.title} storedTitle={authoring.title} /> : undefined}
          >
            <DevelopmentDetail system={{ creator, created: record.createdAt, updated: record.updatedAt }} description={
                  <StrategieUndZieleWorkspaceClient {...common} embedded="strategie" selectedStrategyId={strategyId}
          canManageTargets={canEditStrategy} titleInHeading={canEditStrategy} authoring={authoring} availableMeetings={[]} availableDecisions={[]} orgUnitOptions={orgUnitOptions}/>
            }
            summary={<>
                    <div><dt>Status</dt><dd><StrategyStatus group={group} manage={canEditStrategy}/></dd></div>
                    <DevelopmentSummaryFields strategy id={strategyId} editable={canEditStrategy}
                      key={record.updatedAt.toISOString()} updated={record.updatedAt.toISOString()}
                      owner={authoring.responsibleLabel} personId={authoring.responsiblePersonId}
                      start={authoring.periodStartsAt?.slice(0,10)} end={authoring.periodEndsAt?.slice(0,10)}
                      period={formatStrategyPeriodSummary(authoring) || "Nicht festgelegt"}>
                      <div><dt>Priorität</dt><dd><DevelopmentPriority kind="ClubStrategy" id={group.id} label={group.title} value={group.priority} editable={canEditStrategy}/></dd></div>
                    </DevelopmentSummaryFields>
                    <div><dt>Organisationseinheit</dt><dd>{record.orgUnitAssignments.map(a => a.orgUnit.name).join(", ") || (record.scopeType === "CLUB" ? "Gesamter Verein" : "Organisationseinheit")}</dd></div>
                    {authoring.nextReviewAt && <div><dt>Nächste Überprüfung</dt><dd>{formatStrategyDateLabel(authoring.nextReviewAt)}</dd></div>}
                    <div><dt>Fortschritt</dt><dd className="space-y-1"><CompletionCount count={group.goalProgress} unit="Ziele"/></dd></div>
            </>}>
                <DetailSection title="Ziele">{hierarchy}</DetailSection>
                <DetailSection title="Aktivität"><ArchiveHistory kind="ClubStrategy" id={strategyId} locked={locked} allowed={common.canManageTargets&&!session.user.isImpersonating} entries={await journal(tenantId,"ClubStrategy",strategyId)}/><DevelopmentHistory tenantId={tenantId} id={strategyId} strategy/></DetailSection>
          </DevelopmentDetail>
      </DetailPagePattern>
        </PageShell>;
      }
      return <PageShell fullWidth><ListPagePattern title="Vereinsentwicklung">
        {hierarchy}
      </ListPagePattern></PageShell>;
}
