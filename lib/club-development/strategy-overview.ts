import { selectOverviewTargets, type OverviewScope } from "./overview-target-selection";
import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/lib/visibility/actor-context";
import {
  applyVisibilityFilter,
  buildVisibilityWhere,
  canSeeEntity,
} from "@/lib/visibility/visibility-filter";
import { computeTargetOutcomePercent } from "./target-outcome-progress";
import {
  describeOutcomeProgressUnknown,
} from "./strategy-progress-presentation";
import {
  readGoalWork,
  formatProgressCountLabel,
} from "./vereinsentwicklung-workspace-progress";
import { resolveStrategyTitle } from "./club-strategy-service";
import { resolveTenantPublicReferenceDisplay } from "@/lib/tenant-public-reference/sce-tenant-public-reference";

type JsonInitiativeRef = { slug?: string; title?: string };

function parseLinkedInitiativeRefs(raw: unknown): JsonInitiativeRef[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item) => item && typeof item === "object") as JsonInitiativeRef[];
}

type JsonOrgRef = { id?: string; title?: string; name?: string };

function firstOrgUnitLabelFromVisibilityRefs(raw: unknown): string | null {
  if (!Array.isArray(raw)) return null;
  for (const item of raw) {
    if (item && typeof item === "object") {
      const label = (item as JsonOrgRef).title ?? (item as JsonOrgRef).name;
      if (typeof label === "string" && label.trim()) return label.trim();
    }
  }
  return null;
}

function formatOrgUnitLabels(labels: string[]): string | null {
  if (labels.length === 0) return null;
  if (labels.length <= 2) return labels.join(", ");
  return `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
}

export type StrategyTargetOverview = {
  id: string;
  createdAt: string;
  publicReference: string | null;
  taskReferences?: string[];
  indexedTaskIds?: string[];
  title: string;
  priority?: import("@prisma/client").TaskPriority;
  status: string;
  responsibleLabel: string | null;
  endsAt?: string | null;
  ownerId?: string | null;
  ownerImage?: string | null;
  orgUnitLabel: string | null;
  outcomeProgressPercent: number | null;
  linkedInitiativeCount: number;
  deliveryProgressPercent: number | null;
  deliveryProgressCaption: string;
  deliveryProgressCount?: { completed: number; total: number };
  linkedClubStrategyId: string | null;
  linkedClubStrategyTitle: string | null;
  outcomeProgressUnknownReason: string | null;
  deliveryProgressUnknownReason: string | null;
  metrics: {
    id: string;
    label: string;
    unit?: string | null;
    type?: import("@prisma/client").TargetMetricType;
    targetValue: number;
    currentValue: number;
    direction: string;
    outcomePercent: number | null;
  }[];
};

export async function loadStrategyOverview(
  actor: ActorContext,
  preview?: OverviewScope,
  { includeStrategyMetadata = true, includeTicketIndex = false } = {},
): Promise<{ targets: StrategyTargetOverview[] }> {
  if (
    !actor.tenantId ||
    !actor.permissionKeys.some((key) =>
      ["targets.view", "targets.manage", "initiatives.view", "initiatives.manage"].includes(key),
    )
  ) {
    return { targets: [] };
  }

  const tenantId = actor.tenantId;

  // Constrain department reads early. Visibility and the preview limit still apply in that order.
  const ids = preview?.ids ? [...preview.ids] : null;
  if (ids?.length === 0) return { targets: [] };
  const targetScope = ids ? { targetId: { in: ids } } : {};

  const [targetRows, linkRows, initiatives] = await Promise.all([
    prisma.target.findMany({
      where: { tenantId, ...buildVisibilityWhere(actor), ...(ids ? { id: { in: ids } } : {}) },
      select: {
        id: true,
        createdAt: true,
        tenantPublicNumber: true, scePublicNumber: true, tenant: { select: { publicReferenceShortCode: true } },
        endsAt: true,
        responsiblePersonId: true,
        responsiblePerson: { select: { tenantId: true, isActive: true, firstName: true, lastName: true, displayName: true, imageUrl: true } },
        title: true,
        priority: true, status: true,
        linkedInitiativeRefs: true,
        visibilityScope: true,
        createdByUserId: true,
        visibleRoleRefs: true,
        visibleUserRefs: true,
        visibleTeamRefs: true,
        visibleOrgUnitRefs: true,
        visiblePersonRefs: true,
        visibleTargetGroupRefs: true,
        metrics: {
          select: {
            id: true,
            label: true,
            type: true, unit: true,
            direction: true,
            targetValue: true,
            currentValue: true,
          },
          orderBy: { sortOrder: "asc" },
        },
      },
      // Bulk-created goals can share a timestamp. An owner edit must not reorder peers.
      orderBy: [{ workspaceRank: "asc" }, { status: "asc" }, { createdAt: "desc" }, { id: "asc" }],
    }),
    prisma.initiativeTargetLink.findMany({
      where: { tenantId, ...targetScope },
      select: { targetId: true, initiativeId: true },
    }),
    prisma.initiative.findMany({
      where: { tenantId },
      select: {
        id: true,
        slug: true,
        visibilityScope: true,
        createdByUserId: true,
        visibleRoleRefs: true,
        visibleUserRefs: true,
        visibleTeamRefs: true,
        visibleOrgUnitRefs: true,
        visiblePersonRefs: true,
        visibleTargetGroupRefs: true,
      },
    }),
  ]);

  // The combined board already has visibility-filtered strategy links.
  const [focusLinks, orgUnits] = includeStrategyMetadata ? await Promise.all([
    prisma.clubStrategyFocusTarget.findMany({
      where: { tenantId, ...targetScope },
      select: {
        targetId: true,
        clubStrategy: {
          select: {
            id: true,
            title: true,
            scopeType: true,
            scopeOrgUnitId: true,
            orgUnitAssignments: { select: { orgUnitId: true } },
          },
        },
      },
    }),
    prisma.orgUnit.findMany({
      where: { tenantId, status: "ACTIVE" },
      select: { id: true, name: true },
    }),
  ]) : [[], []] as const;

  const orgUnitNameById = new Map(orgUnits.map((row) => [row.id, row.name]));

  const focusMetaByTargetId = new Map<
    string,
    {
      orgUnitLabel: string | null;
      linkedClubStrategyId: string;
      linkedClubStrategyTitle: string;
    }
  >();
  for (const link of focusLinks) {
    const strategy = link.clubStrategy;
    const orgIds = [
      ...strategy.orgUnitAssignments.map((row) => row.orgUnitId),
      ...(strategy.scopeOrgUnitId ? [strategy.scopeOrgUnitId] : []),
    ].filter((id, index, arr) => arr.indexOf(id) === index);
    const orgLabels = orgIds
      .map((id) => orgUnitNameById.get(id) ?? null)
      .filter((label): label is string => Boolean(label));
    const orgUnitLabel =
      strategy.scopeType === "CLUB" && orgLabels.length === 0
        ? "Gesamtverein"
        : formatOrgUnitLabels(orgLabels);
    const strategyOrgLabels = orgLabels.length > 0 ? orgLabels : orgUnitLabel ? [orgUnitLabel] : [];
    focusMetaByTargetId.set(link.targetId, {
      orgUnitLabel,
      linkedClubStrategyId: strategy.id,
      linkedClubStrategyTitle: resolveStrategyTitle(strategy.title, strategy.scopeType, strategyOrgLabels),
    });
  }

  const visibleTargets = selectOverviewTargets(applyVisibilityFilter(targetRows, actor),preview);
  const visibleInitiatives = applyVisibilityFilter(initiatives, actor);
  const visibleInitiativeIds = new Set(visibleInitiatives.map((i) => i.id));
  const slugToInitiativeId = new Map(
    visibleInitiatives.filter((i) => i.slug).map((i) => [i.slug, i.id]),
  );

  const linksByTarget = new Map<string, Set<string>>();
  for (const link of linkRows) {
    if (!visibleInitiativeIds.has(link.initiativeId)) continue;
    const set = linksByTarget.get(link.targetId) ?? new Set<string>();
    set.add(link.initiativeId);
    linksByTarget.set(link.targetId, set);
  }

  const targets: StrategyTargetOverview[] = [];
  const progress = await readGoalWork(actor, visibleTargets.map(t => t.id), linksByTarget);
  const taskIds = includeTicketIndex
    ? [...new Set(visibleTargets.flatMap(t => progress([t.id]).contributingTaskIds))]
    : [];
  const tickets = taskIds.length ? await prisma.task.findMany({
    where: { tenantId, id: { in: taskIds } },
    select: { id: true, tenantPublicNumber: true, scePublicNumber: true, tenant: { select: { publicReferenceShortCode: true } }, },
  }) : [];
  const ticketIndex = new Map(tickets.map(row => [row.id, resolveTenantPublicReferenceDisplay({tenantShortCode:row.tenant?.publicReferenceShortCode,tenantPublicNumber:row.tenantPublicNumber,legacyScePublicNumber:row.scePublicNumber})] as const));

  for (const target of visibleTargets) {
    const initiativeIds = new Set(linksByTarget.get(target.id) ?? []);
    for (const ref of parseLinkedInitiativeRefs(target.linkedInitiativeRefs)) {
      if (ref.slug) {
        const id = slugToInitiativeId.get(ref.slug);
        if (id) initiativeIds.add(id);
      }
    }

    const delivery = progress([target.id]);
    const deliveryProgressCaption = formatProgressCountLabel(delivery);
    const deliveryProgressPercent =
      delivery.totalCount > 0 ? delivery.percent : delivery.totalCount === 0 ? 0 : null;

    const outcomeProgressPercent = computeTargetOutcomePercent(target.metrics);

    const focusMeta = focusMetaByTargetId.get(target.id);
    const p = target.responsiblePerson;
    const owner = p?.isActive && p.tenantId === tenantId ? p : null;
    const responsibleLabel = owner ? owner.displayName || [owner.firstName, owner.lastName].join(" ") : null;
    const orgUnitLabel =
      focusMeta?.orgUnitLabel ?? firstOrgUnitLabelFromVisibilityRefs(target.visibleOrgUnitRefs);

    targets.push({
      id: target.id,
      createdAt: target.createdAt.toISOString(),
      publicReference: resolveTenantPublicReferenceDisplay({tenantShortCode:target.tenant?.publicReferenceShortCode,tenantPublicNumber:target.tenantPublicNumber,legacyScePublicNumber:target.scePublicNumber}),
      indexedTaskIds: includeTicketIndex && actor.permissionKeys.some(p => p === "tasks.view" || p === "tasks.manage")
        ? delivery.contributingTaskIds.filter(id => ticketIndex.has(id)) : undefined,
      taskReferences: delivery.contributingTaskIds.flatMap(id => ticketIndex.get(id) || [] ),
      title: target.title,
      priority: target.priority, status: target.status,
      responsibleLabel,
      endsAt: target.endsAt?.toISOString() ?? null,
      ownerId: target.responsiblePersonId,
      ownerImage: owner?.imageUrl ?? null,
      orgUnitLabel,
      outcomeProgressPercent,
      linkedInitiativeCount: initiativeIds.size,
      deliveryProgressPercent,
      deliveryProgressCaption,
      deliveryProgressCount: actor.permissionKeys.some(key => key === "tasks.view" || key === "tasks.manage")
        ? { completed: delivery.completedCount, total: delivery.totalCount } : undefined,
      linkedClubStrategyId: focusMeta?.linkedClubStrategyId ?? null,
      linkedClubStrategyTitle: focusMeta?.linkedClubStrategyTitle ?? null,
      outcomeProgressUnknownReason: describeOutcomeProgressUnknown(target.metrics),
      deliveryProgressUnknownReason: null,
      metrics: target.metrics.map((m) => ({
        id: m.id,
        label: m.label, type: m.type, unit: m.unit,
        targetValue: m.targetValue,
        currentValue: m.currentValue,
        direction: m.direction,
        outcomePercent: computeTargetOutcomePercent([
          {
            targetValue: m.targetValue,
            currentValue: m.currentValue,
            direction: m.direction,
          },
        ]),
      })),
    });
  }

  return { targets };
}

export async function canActorSeeInitiative(actor: ActorContext, initiativeId: string) {
  if (!actor.tenantId) return false;
  const row = await prisma.initiative.findFirst({
    where: { id: initiativeId, tenantId: actor.tenantId },
    select: {
      visibilityScope: true,
      createdByUserId: true,
      visibleRoleRefs: true,
      visibleUserRefs: true,
      visibleTeamRefs: true,
      visibleOrgUnitRefs: true,
      visiblePersonRefs: true,
      visibleTargetGroupRefs: true,
    },
  });
  if (!row) return false;
  return canSeeEntity(row, actor);
}
