import DevelopmentPriority from "@/components/admin/club-development/DevelopmentPriority";
import DevelopmentHistory from "@/components/admin/club-development/DevelopmentHistory";
import { GoalHeading, GoalStatus, GoalTextField } from "@/components/admin/club-development/DevelopmentGoalFields";
import Link from "next/link";
import {
  VEREINSLEITUNG_INNER_ROW_CLASS,
  VEREINSLEITUNG_PANEL_CLASS,
  
} from "@/components/admin/vereinsleitung/vereinsleitungSurfaceStyles";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { notFound } from "next/navigation";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import { getTargetById } from "@/lib/targets/queries";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import TargetMetricProgress from "@/components/admin/targets/TargetMetricProgress";
import TargetDataPointForm from "@/components/admin/targets/TargetDataPointForm";
import TargetStageActions from "@/components/admin/targets/TargetStageActions";
import TargetLinksPanel from "@/components/admin/targets/TargetLinksPanel";
import TargetTasksSection from "@/components/admin/targets/TargetTasksSection";
import { loadTargetTaskOverview } from "@/lib/club-development/target-connected-tasks";
import GoalDocumentsSection from "@/components/admin/targets/GoalDocumentsSection";
import GoalStrategyPicker from "@/components/admin/targets/GoalStrategyPicker";
import { resolveStrategyTitle } from "@/lib/club-development/club-strategy-service";
import {
  formatProgressCountLabel,
} from "@/lib/club-development/vereinsentwicklung-workspace-progress";
import { resolveTargetCreatorDisplayName } from "@/lib/club-development/target-creator-display";
import { buildZielDetailHref } from "@/lib/club-development/vereinsentwicklung-target-task-create-routing";
import { parseOrgEinheitQuery } from "@/lib/club-development/vereinsentwicklung-workspace-org-filter";
import TargetDeleteButton from "@/components/admin/targets/TargetDeleteButton";
import ReviewStageBadge from "@/components/admin/shared/ReviewStageBadge";
import TargetMetricsEmptyState from "@/components/admin/targets/TargetMetricsEmptyState";
import { CD_TARGET_COPY } from "@/lib/club-development/product-copy";
import {
  TARGET_CATEGORY_LABELS,
  formatTargetPeriodLabel,
} from "@/lib/targets/target-presentation";
import DevelopmentTicket from "@/components/admin/club-development/DevelopmentTicket";
import Section from "@/components/admin/club-development/SceClubDevelopmentSectionShell";
import { PageShell } from "@/components/ui/page";
import { DetailPagePattern } from "@/components/ui/patterns";
import { resolveTenantPublicReferenceDisplay } from "@/lib/tenant-public-reference/sce-tenant-public-reference";
import { Edit, ArrowLeft, Calendar, Tag } from "lucide-react";

function formatSwissDate(value: Date | string) {
  return new Intl.DateTimeFormat("de-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(value));
}

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ status?: string; created?: string; orgEinheit?: string }>;
};

export default async function TargetDetailPage({ params, searchParams }: PageProps) {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const { id } = await params;
  const qp = (await searchParams) ?? {};
  const actor = await getActorContext(session.user, session.user?.activeTenantId ?? undefined);
  const target = await getTargetById(id, actor);

  if (!target) notFound();

  // Resolve permanent-delete authority for delete button visibility
  const tenantId = session.user?.activeTenantId;
  const meta = tenantId ? (await prisma.target.findFirst({
    where: { tenantId, id },
    select: { priority:true, responsiblePerson: { select: { tenantId:true, isActive:true, displayName:true, firstName:true, lastName:true } } },
  })) : null;
  const person = meta?.responsiblePerson;
  const owner = person?.isActive && person.tenantId === tenantId
    ? person.displayName || [person.firstName, person.lastName].filter(Boolean).join(" ") : null;
  let canDelete = false;
  let canManageTarget = false;
  if (tenantId) {
    const resolver = createEffectivePermissionResolver(prisma);
    canDelete = await resolver.hasTenantDeletionAuthority({
      userId: session.user.id,
      permission: PERMISSIONS.TARGETS_DELETE,
      tenantId,
    });
    canManageTarget = actor.permissionKeys.includes(PERMISSIONS.TARGETS_MANAGE) && !session.user.isImpersonating;
  }

  const categoryLabel = TARGET_CATEGORY_LABELS[target.category] ?? target.category;
  const periodDisplay = formatTargetPeriodLabel(target.period, target.periodLabel);
  const orgUnitId = parseOrgEinheitQuery(qp);
  const detailReturnTo = buildZielDetailHref(id, orgUnitId);
  const canReadGoalDocuments = actor.permissionKeys.some(key => key === PERMISSIONS.WORKSPACE_VIEW || key === PERMISSIONS.WORKSPACE_MANAGE);
  const canReadTargetTasks = actor.permissionKeys.some(key => key === PERMISSIONS.TASKS_VIEW || key === PERMISSIONS.TASKS_MANAGE);
  const canCreateTargetTasks =
    actor.permissionKeys.includes(PERMISSIONS.TARGETS_VIEW) &&
    actor.permissionKeys.includes(PERMISSIONS.TASKS_MANAGE) && !session.user.isImpersonating;
  const [{connectedTasks, targetDelivery}, creatorDisplayName, strategies, tenantRow] =
    await Promise.all([
    loadTargetTaskOverview(actor, id, detailReturnTo),
    tenantId ? resolveTargetCreatorDisplayName(tenantId, target.createdByUserId) : Promise.resolve(null),
    tenantId ? prisma.clubStrategy.findMany({
      where: { tenantId, ...(!canManageTarget ? { focusTargets: { some: { tenantId, targetId: id } } } : {}) },
      select: {
        id: true, title: true, scopeType: true, scePublicNumber: true, tenantPublicNumber: true,
        orgUnitAssignments: { select: { orgUnit: { select: { name: true } } } },
        focusTargets: { where: { tenantId, targetId: id }, select: { id: true } },
      },
      orderBy: [{ title: "asc" }, { id: "asc" }],
    }) : [],
    tenantId
      ? prisma.tenant.findUnique({
          where: { id: tenantId },
          select: { publicReferenceShortCode: true },
        })
      : Promise.resolve(null),
  ]);
  const targetPublicReference = resolveTenantPublicReferenceDisplay({
    tenantShortCode: tenantRow?.publicReferenceShortCode,
    tenantPublicNumber: target.tenantPublicNumber,
    legacyScePublicNumber: target.scePublicNumber,
  });
  const targetDeliveryCaption = formatProgressCountLabel(targetDelivery);
  const targetDeliveryPercent =
    targetDelivery.totalCount > 0 ? targetDelivery.percent : 0;
  const choices = strategies.map(s => ({
    id: s.id,
    title: resolveStrategyTitle(s.title, s.scopeType, s.orgUnitAssignments.map(a => a.orgUnit.name)),
    publicReference: resolveTenantPublicReferenceDisplay({
      tenantShortCode: tenantRow?.publicReferenceShortCode,
      tenantPublicNumber: s.tenantPublicNumber,
      legacyScePublicNumber: s.scePublicNumber,
    }),
    assigned: s.focusTargets.length > 0,
  }));
  const showCreatedBanner = qp.created === "1";

  return (
    <PageShell fullWidth>
      <DetailPagePattern
        eyebrow={<DevelopmentTicket kind="Ziel" reference={targetPublicReference} testId="target-detail-public-reference"/>}
        title={target.title}
        heading={canManageTarget ? <GoalHeading key={id} id={id} title={target.title} /> : undefined}
        breadcrumbs={[
          { label: "Vereinsleitung", href: "/vereinsleitung" },
          { label: "Vereinsentwicklung", href: "/vereinsleitung/club-entwicklung" },
          { label: "Ziel" },
        ]}
        headerActions={
          <div className="flex flex-wrap items-center gap-2">
            
            <Link
              href="/vereinsleitung/club-entwicklung"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)]"
            >
              <ArrowLeft className="h-4 w-4" />
              Zurück<span className="hidden sm:inline"> zur Übersicht</span>
            </Link>
            {canManageTarget && <Link
              href={`/vereinsleitung/targets/${id}/edit`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-2)]"
            >
              <Edit className="h-4 w-4" />
              Weitere Einstellungen
            </Link>}
          </div>
        }
      >
      {qp.status === "saved" ? (
        <div className="rounded-[20px] border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-medium text-emerald-800">
          Änderungen wurden gespeichert.
        </div>
      ) : null}

      <div className="grid min-w-0 gap-6 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]">
        <div className="min-w-0 space-y-4">
          <Section title="Beschreibung">
            <GoalTextField id={id} field="description" value={target.description} editable={canManageTarget}/>
          </Section>
          {canReadTargetTasks && <TargetTasksSection
            targetId={id}
            targetTitle={target.title}
            tasks={connectedTasks}
            canCreate={canCreateTargetTasks}
            returnTo={detailReturnTo}
            orgUnitId={orgUnitId}
            showCreatedBanner={showCreatedBanner}
            deliveryProgressCaption={targetDeliveryCaption}
            deliveryProgressPercent={targetDeliveryPercent}
            deliveryProgressCount={ {completed:targetDelivery.completedCount,total:targetDelivery.totalCount} }
          />}
          {canReadGoalDocuments && <Section title="Dokumente">
            <GoalDocumentsSection key={id} targetId={id} canManage={canManageTarget} />
          </Section>}
          {tenantId && <Section title="Aktivität"><DevelopmentHistory tenantId={tenantId} id={id}/></Section>}
          <section className={VEREINSLEITUNG_PANEL_CLASS}>
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text-2)]">
                {categoryLabel}
              </span>
              <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text-2)]">
                {periodDisplay}
              </span>
              {target.ageGroupHint ? (
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text-2)]">
                  {target.ageGroupHint}
                </span>
              ) : null}
              {target.requiresFourEyeReview ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">
                  <ProductDomainSceIcon name="roles-access" size={12} />
                  4-Augen
                </span>
              ) : null}
            </div>

            {target.metrics.length === 0 ? (
              <TargetMetricsEmptyState targetId={id} canManage={canManageTarget} />
            ) : (
              <div className="space-y-8">
                {target.metrics.map((metric) => (
                  <div key={metric.id}>
                    <TargetMetricProgress
                      label={metric.label}
                      type={metric.type}
                      direction={metric.direction}
                      targetValue={metric.targetValue}
                      currentValue={metric.currentValue}
                      unit={metric.unit}
                    />

                    {metric.notes ? (
                      <p className="mt-2 text-xs text-[var(--text-2)]">{metric.notes}</p>
                    ) : null}

                    <div className="mt-3">
                      <TargetDataPointForm
                        targetId={id}
                        metricId={metric.id}
                        metricLabel={metric.label}
                        metricType={metric.type}
                        unit={metric.unit}
                      />
                    </div>

                    {metric.dataPoints.length > 0 ? (
                      <div className="mt-3 space-y-1.5">
                        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-slate-400">
                          Letzte Messwerte
                        </p>
                        {metric.dataPoints.slice(0, 5).map((dp) => (
                          <div
                            key={dp.id}
                            className={`flex flex-wrap items-center justify-between gap-2 ${VEREINSLEITUNG_INNER_ROW_CLASS}`}
                          >
                            <span className="text-[12px] font-semibold text-[var(--foreground)]">
                              {dp.value}
                              {metric.unit ? ` ${metric.unit}` : ""}
                            </span>
                            <div className="flex items-center gap-3 text-xs text-[var(--text-2)]">
                              {dp.note ? <span>{dp.note}</span> : null}
                              <span>{formatSwissDate(dp.measuredAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>



        </div>
        <aside id="record-summary" tabIndex={-1} className="scroll-mt-24 min-w-0 space-y-4 lg:border-l lg:border-[var(--border)]/60 lg:pl-5">
          <Section title="Zusammenfassung">
            <dl className="space-y-3 [&_dt]:text-[11px] [&_dt]:font-semibold [&_dt]:uppercase [&_dt]:text-[var(--text-2)]">
              <div>
                <dt className="text-xs text-slate-400 mb-1">{CD_TARGET_COPY.targetStatusLabel}</dt>
                <dd>
                  <GoalStatus id={id} title={target.title} status={target.status} editable={canManageTarget}/>
                </dd>
              </div>

              <div>
                <dt>Priorität</dt><dd><DevelopmentPriority kind="Target" id={id} label={target.title} value={meta?.priority} editable={canManageTarget && !session.user.isImpersonating}/></dd>
              </div>
              <div>
                <dt>Strategie</dt>
                <dd><GoalStrategyPicker goalId={id} choices={choices} editable={canManageTarget && !session.user.isImpersonating}/></dd>
              </div>
              <div><dt className="text-xs text-[var(--text-2)]">Verantwortlich</dt><dd className="text-sm">{owner || "Nicht zugewiesen"}</dd></div>
              <div className="flex items-start gap-3">
                <Tag className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div>
                  <dt className="text-xs text-slate-400">Kategorie</dt>
                  <dd className="text-sm font-medium text-[var(--foreground)]">{categoryLabel}</dd>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div>
                  <dt className="text-xs text-slate-400">Zeitraum</dt>
                  <dd className="text-sm font-medium text-[var(--foreground)]">
                    {periodDisplay}
                    {target.startsAt && target.endsAt ? (
                      <span className="block text-xs font-normal text-[var(--text-2)]">
                        {formatSwissDate(target.startsAt)} – {formatSwissDate(target.endsAt)}
                      </span>
                    ) : null}
                  </dd>
                </div>
              </div>

              {target.sportCategory ? (
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 text-slate-400 text-[13px]">⚽</span>
                  <div>
                    <dt className="text-xs text-slate-400">Sportkategorie</dt>
                    <dd className="text-sm font-medium text-[var(--foreground)]">{target.sportCategory}</dd>
                  </div>
                </div>
              ) : null}

              {creatorDisplayName ? (
                <div>
                  <dt className="text-xs text-slate-400 mb-1">{CD_TARGET_COPY.createdByLabel}</dt>
                  <dd className="text-sm font-medium text-[var(--foreground)]">{creatorDisplayName}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-slate-400 mb-1">Erstellt</dt>
                <dd className="text-sm font-medium text-[var(--foreground)]">
                  {formatSwissDate(target.createdAt)}
                </dd>
              </div>
            </dl>
            {canDelete && <div className="mt-5 border-t border-[var(--border)] pt-4"><TargetDeleteButton targetId={id} targetTitle={target.title} /></div>}
          </Section>

          <details open={target.requiresFourEyeReview || target.reviewStage !== "DRAFT" ? true : undefined} className={VEREINSLEITUNG_PANEL_CLASS}>
            <summary className="mb-4 flex cursor-pointer items-center gap-2">
              <ProductDomainSceIcon name="roles-access" size={16} className="h-4 w-4 text-slate-400" />
              <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--text-2)]">
                {CD_TARGET_COPY.governanceSection}
              </h3>
            </summary>

            <div className="space-y-3">
              <div>
                <p className="text-xs text-slate-400 mb-1.5">{CD_TARGET_COPY.reviewStatusLabel}</p>
                <ReviewStageBadge stage={target.reviewStage} />
              </div>

              {target.reviewedAt ? (
                <div>
                  <p className="text-xs text-slate-400 mb-0.5">Geprüft am</p>
                  <p className="text-sm font-medium text-[var(--foreground)]">
                    {formatSwissDate(target.reviewedAt)}
                  </p>
                </div>
              ) : null}

              <div>
                <p className="text-xs text-slate-400 mb-2">Statuswechsel</p>
                <TargetStageActions
                  targetId={id}
                  currentStage={target.reviewStage}
                />
              </div>
            </div>
          </details>

          {target.metrics.length > 0 ? (
            <section className={VEREINSLEITUNG_PANEL_CLASS}>
              <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--text-2)]">
                Fortschritt
              </h3>
              <div className="space-y-4">
                {target.metrics.map((metric) => (
                  <TargetMetricProgress
                    key={metric.id}
                    label={metric.label}
                    type={metric.type}
                    direction={metric.direction}
                    targetValue={metric.targetValue}
                    currentValue={metric.currentValue}
                    unit={metric.unit}
                  />
                ))}
              </div>
            </section>
          ) : null}

          <details className="rounded-xl border border-[var(--border)] p-3"><summary className="cursor-pointer text-sm font-medium">Sitzungsverknüpfungen</summary><div className="mt-3"><TargetLinksPanel targetId={id} linkedMeetingRefsRaw={target.linkedMeetingRefs} /></div></details>
        </aside>
      </div>
      </DetailPagePattern>
    </PageShell>
  );
}
