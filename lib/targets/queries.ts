/**
 * Target query helpers — server-only.
 *
 * All queries now accept an ActorContext and apply VisibilityScope filtering,
 * consistent with Meeting and Initiative queries.
 *
 * 404-masking: getTargetById() returns null for records the actor cannot see.
 *
 * TODO: Phase 2 — push RESTRICTED filtering into the DB query using
 *   PostgreSQL JSONB @> for role/user overlap checks (same as Meeting/Initiative).
 */

import { closedStrategyLink } from "@/lib/club-development/archive-scope";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { buildVisibilityWhere, applyVisibilityFilter, canSeeEntity } from "@/lib/visibility/visibility-filter";

const TARGET_VISIBILITY_SELECT = {
  visibilityScope: true,
  createdByUserId: true,
  visibleRoleRefs: true,
  visibleUserRefs: true,
  visibleTeamRefs: true,
  visibleOrgUnitRefs: true,
  visiblePersonRefs: true,
  // Phase D: target group visibility refs
  visibleTargetGroupRefs: true,
} as const;

function targetListQuery(actor: ActorContext) {
  if (
    !actor.tenantId ||
    !actor.permissionKeys.some((key) =>
      ["targets.view", "targets.manage"].includes(key),
    )
  ) return null;
  return {
    where: { tenantId: actor.tenantId, ...buildVisibilityWhere(actor) },
    orderBy: [{ status: "asc" as const }, { createdAt: "desc" as const }],
  };
}

export async function getTargets(actor: ActorContext) {
  const query = targetListQuery(actor);
  if (!query) return [];
  const rows = await prisma.target.findMany({
    ...query,
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      status: true,
      period: true,
      periodLabel: true,
      reviewStage: true,
      requiresFourEyeReview: true,
      startsAt: true,
      endsAt: true,
      ...TARGET_VISIBILITY_SELECT,
      metrics: {
        select: {
          id: true,
          label: true,
          type: true,
          direction: true,
          targetValue: true,
          currentValue: true,
          unit: true,
          sortOrder: true,
        },
        orderBy: { sortOrder: "asc" },
      },
    },
  });
  return applyVisibilityFilter(rows, actor);
}

/** The board overview uses only the first metric and the visible target status. */
export async function getTargetOverviewCards(actor: ActorContext) {
  const query = targetListQuery(actor);
  if (!query) return [];
  const rows = await prisma.target.findMany({
    ...query,
    select: {
      id: true,
      title: true,
      category: true,
      status: true,
      ...TARGET_VISIBILITY_SELECT,
      metrics: {
        select: { direction: true, targetValue: true, currentValue: true },
        orderBy: { sortOrder: "asc" },
        take: 1,
      },
    },
  });
  return applyVisibilityFilter(rows, actor);
}

export type TargetOverviewCard = Awaited<ReturnType<typeof getTargetOverviewCards>>[number];

export async function getTargetById(id: string, actor: ActorContext) {
  if (
    !actor.tenantId ||
    !actor.permissionKeys.some((key) =>
      ["targets.view", "targets.manage"].includes(key),
    )
  ) return null;
  const target = await prisma.target.findFirst({
    where: { id, tenantId: actor.tenantId },
    select: {
      id: true,
      scePublicNumber: true,
      tenantPublicNumber: true,
      title: true,
      description: true,
      category: true,
      status: true,
      period: true,
      periodLabel: true,
      moduleKey: true,
      sportCategory: true,
      ageGroupHint: true,
      startsAt: true,
      endsAt: true,
      nudgeJson: true,
      reviewStage: true,
      requiresFourEyeReview: true,
      reviewedByUserId: true,
      reviewedAt: true,
      linkedInitiativeRefs: true,
      linkedMeetingRefs: true,
      createdAt: true,
      updatedAt: true,
      clubStrategyFocusLinks: {
        where: closedStrategyLink(actor.tenantId), select: { id: true }, take: 1,
      },
      ...TARGET_VISIBILITY_SELECT,
      metrics: {
        select: {
          id: true,
          label: true,
          type: true,
          direction: true,
          targetValue: true,
          currentValue: true,
          unit: true,
          notes: true,
          sortOrder: true,
          dataPoints: {
            select: {
              id: true,
              value: true,
              note: true,
              measuredAt: true,
            },
            orderBy: { measuredAt: "desc" },
            take: 10,
          },
        },
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  if (!target) return null;
  // 404-mask: return null if actor cannot see this target
  if (!canSeeEntity(target, actor)) return null;
  const { clubStrategyFocusLinks, ...detail } = target;
  return { ...detail, strategyLocked: clubStrategyFocusLinks.length > 0 };
}

export type TargetListItem = Awaited<ReturnType<typeof getTargets>>[number];
export type TargetDetail = Awaited<ReturnType<typeof getTargetById>>;
export type TargetMetricWithDataPoints = NonNullable<TargetDetail>["metrics"][number];
