/**
 * lib/weekplanner/queries.ts
 *
 * WEEKPLANNER-01A — Canonical Weekplanner Foundation.
 *
 * Read-only aggregator over the three EXISTING canonical planning sources —
 * introduces no second planning database, no duplicated TrainingSession/
 * Event rows, and no parallel allocation model:
 *
 *   - TrainingSession, via the canonical lib/training/session-generation-
 *     service.ts::listTrainingSessions() (already tenant-scoped, already
 *     resolves TRAININGCENTER-02 occurrence-level reschedule overrides).
 *     Resource allocation is resolved the same way TrainingCenter's own
 *     availability aggregator does it (lib/facilities/availability-
 *     service.ts): a TrainingSessionAllocation override for a given
 *     allocation group (Spielfeld/Halle vs. Garderobe — see
 *     lib/training/allocation-groups.ts) wins when present, otherwise the
 *     parent TrainingSeries' TrainingAllocation default applies.
 *
 *   - Event(type=MATCH), via the canonical lib/matchcenter/query-
 *     service.ts::listMatchcenterMatches(). Only HOME matches are surfaced
 *     — an AWAY match is never FC Allschwil's facility occupancy (product
 *     requirement). Facility allocation is still the legacy Wochenplan V1
 *     Event.pitchCode / homeDressingRoomCode / awayDressingRoomCode string
 *     fields (NOT migrated in this slice, per the WEEKPLANNER-01A scope) —
 *     resolved to the canonical FacilityResource by code, exactly like
 *     lib/facilities/availability-service.ts#findMatchConflicts already
 *     does for guided creation.
 *
 *   - Event(type=TOURNAMENT), via the canonical lib/tournaments/tournament-
 *     service.ts::listTournaments(). Only HOME tournaments are surfaced.
 *     Facility allocation is the canonical TournamentResourceAllocation
 *     (Spielfeld/Halle) + per-participant TournamentParticipantAllocation
 *     (Garderobe) — already keyed by FacilityResource id, no code
 *     resolution needed.
 *
 * Security invariants:
 *   - tenantId always comes from a trusted session context — never from
 *     client-supplied input.
 *   - Every query below is scoped by tenantId; a cross-tenant TrainingSeries/
 *     TrainingSession/FacilityResource/Event can never leak into the result.
 *
 * WEEKPLANNER-01B — Multiple Planning Variants.
 *
 * `getWeekplannerWeek()` accepts an optional `planId`. When present, this
 * module additionally loads that WeekplannerPlan's sparse
 * WeekplannerPlanAllocation override rows (scoped by tenantId +
 * weekplannerPlanId — a planId belonging to a different tenant simply
 * yields zero rows, i.e. behaves exactly like no plan selected) and
 * resolves each item's Spielfeld/Halle and Garderobe allocations as
 * (plan override, if any) else (Standardplan default) — "override by
 * presence, per allocation group", mirroring the identical
 * TrainingSessionAllocation-over-TrainingAllocation precedence already
 * used for TRAINING above. When `planId` is omitted, every code path below
 * is byte-for-byte identical to WEEKPLANNER-01A — the Standardplan.
 *
 * Because the override map is scoped to exactly one plan per call, and
 * conflict detection (view-model.ts) always runs against this call's
 * already-resolved EFFECTIVE items, two different plans' conflicts can
 * never leak into each other — conflict isolation falls out of this
 * request-scoped resolution, with no changes needed to view-model.ts.
 *
 * WEEKPLANNER-01D — Alternative Time Overrides.
 *
 * Exactly the same "override by presence" resolution, applied to each
 * item's start/end instead of its FacilityResource allocations — see
 * findWeekplannerPlanTimeOverrides()/resolveEffectiveTime() below and
 * lib/weekplanner/plan-service.ts's WeekplannerPlanActivityOverride doc
 * comment. Every item below is built with its EFFECTIVE startAt/endAt
 * (plan override, if any, else canonical) — view-model.ts's conflict
 * detection and day-bucketing therefore automatically operate on effective
 * time with zero changes of their own.
 */

import { prisma } from "@/lib/db/prisma";
import { normalizeFacilityResourceCode } from "@/lib/facilities/facility-resource-reference-guard";
import { isMeaningfulEventInterval } from "@/lib/facilities/resource-occupancy-window";
import { getWochenplanPlanBaselineMode, type WochenplanPlanBaselineMode } from "@/lib/wochenplan/plan-baseline";
import {
  listTrainingSessionsForWeekplanner,
  type WeekplannerTrainingSessionListItem,
} from "@/lib/training/session-generation-service";
import {
  beginWeekQueryParallelGroup,
  endWeekQueryParallelGroup,
  formatWeekQueryProfileTable,
  getWeekQueryProfileReport,
  profileWeekQueryOperation,
  resetWeekQueryProfileQueryCounter,
  runWithWeekQueryProfile,
} from "@/lib/diagnostics/week-query-profile";
import {
  matchTimingToOperationalInput,
  resolveMatchOperationalInterval,
} from "@/lib/match/resolve-match-operational-interval";
import type { TenantMatchOperationalPolicyResolved } from "@/lib/match/tenant-operational-policy-service";
import {
  getTenantClubCrestUrlCached,
  getTenantDressingRoomOccupancyPresetsCached,
  getTenantMatchOperationalPolicyCached,
} from "@/lib/server/request-cache";
import {
  listMatchcenterMatches,
  type MatchcenterQueryDatabase,
} from "@/lib/matchcenter/query-service";
import { enrichWeekplannerItemDressingRoomOccupancy } from "@/lib/dressing-room-occupancy/weekplanner-enrichment";
import type { TenantDressingRoomOccupancyPresets } from "@/lib/dressing-room-occupancy/types";
import {
  resolveTrainingOccurrenceAllocations,
  type TrainingAllocationResourceRow,
} from "@/lib/training/effective-training-allocation-resolution";
import { resolveClubIdentityLogoUrl } from "@/lib/matchcenter/club-identity";
import { resolveMatchcenterCompactSideName } from "@/lib/matchcenter/team-display";
import { listTournaments } from "@/lib/tournaments/tournament-service";
import {
  createAdminServerTimer,
  isScePerfTimingEnabled,
  logAdminServerTiming,
} from "@/lib/planning-hub/admin-server-timing";
import { formatWeekNumberLabel, formatWeekRangeLabel } from "./date";
import { buildWeekplannerWeek } from "./view-model";
import {
  loadTeamSeasonIdByTeamAndSeasonForMatches,
  resolveWeekplannerMatchTeamSeasonId,
} from "./match-team-season-resolution";
import { planOverrideKey, planTimeOverrideKey } from "./plan-override-key";
import type {
  WeekplannerDay,
  WeekplannerItem,
  WeekplannerMatchItem,
  WeekplannerResourceRef,
  WeekplannerTournamentItem,
  WeekplannerTrainingItem,
  WeekplannerVeranstaltungItem,
  WeekplannerWeek,
} from "./types";

export type WeekplannerWindow = {
  from: Date;
  to: Date;
  /** 7 "YYYY-MM-DD" day keys, Monday first (Europe/Zurich calendar dates). */
  days: readonly string[];
  param: string;
  previousParam: string;
  nextParam: string;
};

/**
 * DAYPLANNER-01A — the single-day equivalent of WeekplannerWindow. Comes
 * from lib/training/date-range.ts#resolveTrainingDayWindow — the same
 * DST-safe, Europe/Zurich, TrainingCenter "Tag" boundary resolver already
 * proven correct (see lib/training/__tests__/date-range.test.ts) — not a
 * second date-window implementation.
 */
export type WeekplannerDayWindow = {
  from: Date;
  to: Date;
  /** "YYYY-MM-DD" Europe/Zurich calendar date. */
  date: string;
  param: string;
  previousParam: string;
  nextParam: string;
};

// ── FacilityResource code map (legacy MATCH pitchCode/dressingRoomCode resolution) ──

type FacilityResourceRow = {
  id: string;
  code: string;
  name: string;
  type?: "FULL_PITCH" | "HALF_PITCH" | "DRESSING_ROOM" | "OTHER";
  facility: { id: string; name: string };
};

function resolveResourceByLegacyCode(
  resourceByCode: ReadonlyMap<string, WeekplannerResourceRef>,
  rawCode: string | null | undefined,
): WeekplannerResourceRef | undefined {
  const normalized = rawCode?.trim() ? normalizeFacilityResourceCode(rawCode) : null;
  return normalized ? resourceByCode.get(normalized) : undefined;
}

function toResourceRef(
  row: FacilityResourceRow,
  occupancy: { occupancyBeforeMinutes: number; occupancyAfterMinutes: number } = {
    occupancyBeforeMinutes: 0,
    occupancyAfterMinutes: 0,
  },
): WeekplannerResourceRef {
  return {
    facilityResourceId: row.id,
    facilityId: row.facility.id,
    code: row.code,
    name: row.name,
    facilityName: row.facility.name,
    resourceType: row.type,
    occupancyBeforeMinutes: occupancy.occupancyBeforeMinutes,
    occupancyAfterMinutes: occupancy.occupancyAfterMinutes,
  };
}

async function findFacilityResourceCodeMap(
  tenantId: string,
): Promise<Map<string, WeekplannerResourceRef>> {
  const [resources, aliases] = await Promise.all([
    prisma.facilityResource.findMany({
      where: {
        tenantId,
        status: { not: "ARCHIVED" },
        facility: { status: { not: "ARCHIVED" } },
      },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        facility: { select: { id: true, name: true } },
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.facilityResourceCodeAlias.findMany({
      where: { tenantId },
      select: { code: true, facilityResourceId: true },
    }),
  ]);

  const resourcesById = new Map(resources.map((resource) => [resource.id, resource]));

  const missingAliasResourceIds = [
    ...new Set(
      aliases
        .map((alias) => alias.facilityResourceId)
        .filter((id) => !resourcesById.has(id)),
    ),
  ];

  if (missingAliasResourceIds.length > 0) {
    const aliasTargets = await prisma.facilityResource.findMany({
      where: { tenantId, id: { in: missingAliasResourceIds } },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        facility: { select: { id: true, name: true } },
      },
    });
    for (const resource of aliasTargets) {
      resourcesById.set(resource.id, resource);
    }
  }

  const map = new Map<string, WeekplannerResourceRef>();
  for (const resource of resources) {
    map.set(
      normalizeFacilityResourceCode(resource.code),
      toResourceRef({
        id: resource.id,
        code: resource.code,
        name: resource.name,
        type: resource.type ?? undefined,
        facility: { id: resource.facility.id, name: resource.facility.name },
      }),
    );
  }

  for (const alias of aliases) {
    const key = normalizeFacilityResourceCode(alias.code);
    if (map.has(key)) continue;
    const resource = resourcesById.get(alias.facilityResourceId);
    if (!resource) continue;
    map.set(
      key,
      toResourceRef({
        id: resource.id,
        code: resource.code,
        name: resource.name,
        type: resource.type ?? undefined,
        facility: { id: resource.facility.id, name: resource.facility.name },
      }),
    );
  }

  return map;
}

// ── WEEKPLANNER-01B: plan override resolution ───────────────────────────────
//
// planOverrideKey() itself lives in ./plan-override-key.ts (a pure, I/O-free
// module) so both this server-side resolver and WeekPlannerPage.tsx (a
// server component deciding which override editor to render) share the
// exact same key format without ever drifting apart.

/**
 * Groups a plan's WeekplannerPlanAllocation rows by exactly the key an
 * item's allocation resolution looks up — one entry per
 * (activityType, activityId, allocationGroup, participantId) combination
 * that has at least one override row. A combination absent from this map
 * has NO override — the caller falls back to the Standardplan default for
 * that group.
 */
async function findWeekplannerPlanOverrides(
  tenantId: string,
  planId: string | undefined,
): Promise<Map<string, WeekplannerResourceRef[]>> {
  const map = new Map<string, WeekplannerResourceRef[]>();
  if (!planId) return map;

  const rows = await prisma.weekplannerPlanAllocation.findMany({
    where: { tenantId, weekplannerPlanId: planId },
    select: {
      activityType: true,
      activityId: true,
      allocationGroup: true,
      participantId: true,
      occupancyBeforeMinutes: true,
      occupancyAfterMinutes: true,
      facilityResource: {
        select: { id: true, code: true, name: true, facility: { select: { id: true, name: true } } },
      },
    },
    orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
  });

  for (const row of rows) {
    const key = planOverrideKey(row.activityType, row.activityId, row.allocationGroup, row.participantId);
    const list = map.get(key) ?? [];
    list.push(
      toResourceRef(row.facilityResource, {
        occupancyBeforeMinutes: row.occupancyBeforeMinutes,
        occupancyAfterMinutes: row.occupancyAfterMinutes,
      }),
    );
    map.set(key, list);
  }

  return map;
}

/** Resolves one allocation group as (plan override, if present) else `standardplanDefault` — the "override by presence" rule. */
function resolveEffectiveAllocation(
  overridesByKey: ReadonlyMap<string, WeekplannerResourceRef[]>,
  key: string,
  standardplanDefault: WeekplannerResourceRef[],
): { allocations: WeekplannerResourceRef[]; overridden: boolean } {
  const override = overridesByKey.get(key);
  if (override && override.length > 0) {
    return { allocations: override, overridden: true };
  }
  return { allocations: standardplanDefault, overridden: false };
}

// ── WEEKPLANNER-01D: plan TIME override resolution ──────────────────────────
//
// Mirrors findWeekplannerPlanOverrides()/resolveEffectiveAllocation() above
// exactly, but for one canonical activity's start/end instead of a
// FacilityResource allocation group — see lib/weekplanner/plan-service.ts's
// WeekplannerPlanActivityOverride doc comment for the persisted shape.

type TimeOverrideEntry = { overrideStartAt: Date | null; overrideEndAt: Date | null };

/**
 * Groups a plan's WeekplannerPlanActivityOverride rows by
 * (activityType, activityId) — a combination absent from this map has NO
 * time override; the caller falls back to the canonical Standardplan time
 * for that side (start and/or end independently — see
 * resolveEffectiveTime()).
 */
async function findWeekplannerPlanTimeOverrides(
  tenantId: string,
  planId: string | undefined,
): Promise<Map<string, TimeOverrideEntry>> {
  const map = new Map<string, TimeOverrideEntry>();
  if (!planId) return map;

  const rows = await prisma.weekplannerPlanActivityOverride.findMany({
    where: { tenantId, weekplannerPlanId: planId },
    select: { activityType: true, activityId: true, overrideStartAt: true, overrideEndAt: true },
  });

  for (const row of rows) {
    map.set(planTimeOverrideKey(row.activityType, row.activityId), {
      overrideStartAt: row.overrideStartAt,
      overrideEndAt: row.overrideEndAt,
    });
  }

  return map;
}

/**
 * Resolves one activity's EFFECTIVE start/end as (plan override start/end,
 * if present) else (canonical Standardplan start/end) — independently per
 * side, mirroring resolveEffectiveAllocation()'s "override by presence"
 * rule. `overridden` is true when EITHER side is overridden.
 */
function resolveEffectiveTime(
  timeOverridesByKey: ReadonlyMap<string, TimeOverrideEntry>,
  key: string,
  canonicalStartAt: Date,
  canonicalEndAt: Date,
): { startAt: Date; endAt: Date; canonicalStartAt: Date; canonicalEndAt: Date; overridden: boolean } {
  const override = timeOverridesByKey.get(key);
  const startAt = override?.overrideStartAt ?? canonicalStartAt;
  const endAt = override?.overrideEndAt ?? canonicalEndAt;
  const overridden = Boolean(override?.overrideStartAt || override?.overrideEndAt);
  return { startAt, endAt, canonicalStartAt, canonicalEndAt, overridden };
}

async function resolveWeekplannerPlanBaselineMode(
  tenantId: string,
  planId: string | undefined,
): Promise<WochenplanPlanBaselineMode> {
  if (!planId) return "canonical";

  const row = await prisma.weekplannerPlan.findFirst({
    where: { id: planId, tenantId, archivedAt: null },
    select: { wochenplanPlanId: true },
  });
  if (!row?.wochenplanPlanId) return "canonical";

  const definition = await prisma.wochenplanPlan.findFirst({
    where: { id: row.wochenplanPlanId, tenantId },
    select: { description: true },
  });

  return getWochenplanPlanBaselineMode(definition?.description);
}

function collectActivitiesWithOverrides(
  overridesByKey: ReadonlyMap<string, WeekplannerResourceRef[]>,
  timeOverridesByKey: ReadonlyMap<string, TimeOverrideEntry>,
): Set<string> {
  const present = new Set<string>();

  for (const key of overridesByKey.keys()) {
    const [activityType, activityId] = key.split(":");
    if (activityType && activityId) {
      present.add(`${activityType}:${activityId}`);
    }
  }

  for (const key of timeOverridesByKey.keys()) {
    present.add(key);
  }

  return present;
}

function filterItemsForEmptyBaseline(
  items: WeekplannerItem[],
  activitiesWithOverrides: Set<string>,
): WeekplannerItem[] {
  return items.filter((item) => {
    const activityId = item.type === "TRAINING" ? item.trainingSessionId : item.eventId;
    return activitiesWithOverrides.has(`${item.type}:${activityId}`);
  });
}

// ── TrainingSession → WeekplannerTrainingItem ───────────────────────────────

type AllocationResourceRow = TrainingAllocationResourceRow;

function toWeekplannerResourceRefs(
  rows: readonly AllocationResourceRow[],
): WeekplannerResourceRef[] {
  return rows.map((row) => ({
    facilityResourceId: row.facilityResource.id,
    facilityId: row.facilityResource.facility.id,
    code: row.facilityResource.code,
    name: row.facilityResource.name,
    facilityName: row.facilityResource.facility.name,
    resourceType: row.facilityResource.type as WeekplannerResourceRef["resourceType"],
    occupancyBeforeMinutes: 0,
    occupancyAfterMinutes: 0,
  }));
}

function weekplannerSessionDateBounds(days: readonly string[]): {
  dateFrom: Date;
  dateTo: Date;
} | null {
  if (days.length === 0) return null;
  return {
    dateFrom: new Date(`${days[0]}T00:00:00.000Z`),
    dateTo: new Date(`${days[days.length - 1]}T00:00:00.000Z`),
  };
}

async function buildWeekplannerTrainingItemsFromSessions(
  tenantId: string,
  sessions: readonly WeekplannerTrainingSessionListItem[],
  overridesByKey: ReadonlyMap<string, WeekplannerResourceRef[]>,
  timeOverridesByKey: ReadonlyMap<string, TimeOverrideEntry>,
  tenantPresets: TenantDressingRoomOccupancyPresets,
): Promise<WeekplannerTrainingItem[]> {
  if (sessions.length === 0) return [];

  const seriesIds = [...new Set(sessions.map((session) => session.trainingSeriesId))];
  const sessionIds = sessions.map((session) => session.id);

  const [seriesAllocationRows, sessionOverrideRows] = await Promise.all([
    prisma.trainingAllocation.findMany({
      where: { tenantId, trainingSeriesId: { in: seriesIds } },
      select: {
        trainingSeriesId: true,
        displayOrder: true,
        createdAt: true,
        updatedAt: true,
        facilityResource: {
          select: {
            id: true,
            code: true,
            name: true,
            type: true,
            facility: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.trainingSessionAllocation.findMany({
      where: { tenantId, trainingSessionId: { in: sessionIds } },
      select: {
        trainingSessionId: true,
        displayOrder: true,
        createdAt: true,
        updatedAt: true,
        facilityResource: {
          select: {
            id: true,
            code: true,
            name: true,
            type: true,
            facility: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const seriesAllocationsById = new Map<string, AllocationResourceRow[]>();
  for (const row of seriesAllocationRows) {
    const list = seriesAllocationsById.get(row.trainingSeriesId) ?? [];
    list.push(row);
    seriesAllocationsById.set(row.trainingSeriesId, list);
  }

  const sessionOverridesById = new Map<string, AllocationResourceRow[]>();
  for (const row of sessionOverrideRows) {
    const list = sessionOverridesById.get(row.trainingSessionId) ?? [];
    list.push(row);
    sessionOverridesById.set(row.trainingSessionId, list);
  }

  return sessions.map((session) => {
    const seriesRows = seriesAllocationsById.get(session.trainingSeriesId) ?? [];
    const overrideRows = sessionOverridesById.get(session.id) ?? [];
    const occurrenceAllocations = resolveTrainingOccurrenceAllocations({
      seriesRows,
      sessionOverrideRows: overrideRows,
    });

    // TRAININGCENTER-02 override-by-presence-per-group: any TrainingSessionAllocation
    // override row for a group supersedes that group's series-level default for this
    // occurrence only (see lib/training/session-allocation-service.ts). This
    // resolved value is the Standardplan default the WEEKPLANNER-01B plan
    // override (if any) is layered on top of below.
    const standardplanPitch = toWeekplannerResourceRefs(occurrenceAllocations.pitch);
    const standardplanDressingRoom = toWeekplannerResourceRefs(occurrenceAllocations.dressingRoom);

    const pitch = resolveEffectiveAllocation(
      overridesByKey,
      planOverrideKey("TRAINING", session.id, "PITCH_HALL"),
      standardplanPitch,
    );
    const dressingRoom = resolveEffectiveAllocation(
      overridesByKey,
      planOverrideKey("TRAINING", session.id, "DRESSING_ROOM"),
      standardplanDressingRoom,
    );
    const time = resolveEffectiveTime(
      timeOverridesByKey,
      planTimeOverrideKey("TRAINING", session.id),
      new Date(session.startAt),
      new Date(session.endAt),
    );

    const base = {
      id: `training:${session.id}`,
      tenantId,
      type: "TRAINING" as const,
      startAt: time.startAt,
      endAt: time.endAt,
      canonicalStartAt: time.canonicalStartAt,
      canonicalEndAt: time.canonicalEndAt,
      timeOverridden: time.overridden,
      title: session.trainingSeriesTitle,
      teamNames: [session.teamName],
      pitchAllocations: pitch.allocations,
      dressingRoomAllocations: dressingRoom.allocations,
      canonicalPitchAllocations: standardplanPitch,
      canonicalDressingRoomAllocations: standardplanDressingRoom,
      pitchOverridden: pitch.overridden,
      dressingRoomOverridden: dressingRoom.overridden,
      conflicts: [],
      trainingSeriesId: session.trainingSeriesId,
      trainingSessionId: session.id,
      teamSeasonId: session.teamSeasonId,
    };

    return enrichWeekplannerItemDressingRoomOccupancy(
      base as unknown as WeekplannerTrainingItem,
      "TRAINING",
      tenantPresets,
      {
        mode: session.dressingRoomOccupancyMode,
        beforeMinutes: session.dressingRoomBeforeMinutes,
        afterMinutes: session.dressingRoomAfterMinutes,
      },
    );
  });
}

// ── Event(type=MATCH) → WeekplannerMatchItem (HOME only) ────────────────────

function isAwayHomeAway(value: string | null): boolean {
  return value?.trim().toUpperCase() === "AWAY";
}

function isCancelled(status: string): boolean {
  const normalized = status.trim().toUpperCase();
  return normalized === "CANCELLED" || normalized === "CANCELED";
}

async function loadEventDressingRoomOccupancyMap(
  tenantId: string,
  eventIds: readonly string[],
): Promise<
  Map<
    string,
    {
      dressingRoomOccupancyMode: "DEFAULT" | "CUSTOM";
      dressingRoomBeforeMinutes: number | null;
      dressingRoomAfterMinutes: number | null;
    }
  >
> {
  if (eventIds.length === 0) return new Map();
  const rows = await prisma.event.findMany({
    where: { tenantId, id: { in: [...eventIds] } },
    select: {
      id: true,
      dressingRoomOccupancyMode: true,
      dressingRoomBeforeMinutes: true,
      dressingRoomAfterMinutes: true,
    },
  });
  return new Map(
    rows.map((row) => [
      row.id,
      {
        dressingRoomOccupancyMode: row.dressingRoomOccupancyMode,
        dressingRoomBeforeMinutes: row.dressingRoomBeforeMinutes,
        dressingRoomAfterMinutes: row.dressingRoomAfterMinutes,
      },
    ]),
  );
}

type WeekplannerVeranstaltungEventRow = Awaited<
  ReturnType<typeof fetchWeekplannerVeranstaltungEvents>
>[number];

async function fetchWeekplannerVeranstaltungEvents(
  tenantId: string,
  from: Date,
  to: Date,
) {
  return prisma.event.findMany({
    where: {
      tenantId,
      type: "OTHER",
      status: { notIn: ["CANCELLED"] },
      startAt: { lt: to },
      OR: [{ endAt: { gt: from } }, { endAt: null, startAt: { gte: from } }],
    },
    select: {
      id: true,
      title: true,
      location: true,
      startAt: true,
      endAt: true,
      allDay: true,
      teamSeasonId: true,
      pitchCode: true,
      homeDressingRoomCode: true,
      teamSeason: { select: { team: { select: { name: true } } } },
      eventFacilityAllocations: {
        select: {
          facilityResource: {
            select: {
              id: true,
              code: true,
              name: true,
              type: true,
              facility: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      },
    },
    orderBy: [{ startAt: "asc" }, { title: "asc" }],
  });
}

function mapWeekplannerVeranstaltungEvents(
  tenantId: string,
  events: WeekplannerVeranstaltungEventRow[],
  resourceByCode: ReadonlyMap<string, WeekplannerResourceRef>,
): WeekplannerVeranstaltungItem[] {
  return events.map((event) => {
    const endAt =
      event.endAt ??
      (event.allDay
        ? new Date(event.startAt.getTime() + 24 * 60 * 60_000)
        : new Date(event.startAt.getTime() + 60 * 60_000));
    const pitchAllocations: WeekplannerResourceRef[] = [];
    const dressingRoomAllocations: WeekplannerResourceRef[] = [];
    for (const allocation of event.eventFacilityAllocations) {
      const resource = allocation.facilityResource;
      const ref = toResourceRef(resource);
      if (resource.type === "DRESSING_ROOM") {
        dressingRoomAllocations.push(ref);
      } else if (resource.type === "FULL_PITCH" || resource.type === "HALF_PITCH") {
        pitchAllocations.push(ref);
      }
    }
    if (pitchAllocations.length === 0 && event.pitchCode) {
      const pitchRef = resolveResourceByLegacyCode(resourceByCode, event.pitchCode);
      if (pitchRef) pitchAllocations.push(pitchRef);
    }
    if (dressingRoomAllocations.length === 0 && event.homeDressingRoomCode) {
      const roomRef = resolveResourceByLegacyCode(resourceByCode, event.homeDressingRoomCode);
      if (roomRef) dressingRoomAllocations.push(roomRef);
    }
    const teamNames = event.teamSeason?.team?.name ? [event.teamSeason.team.name] : [];

    return {
      id: `veranstaltung:${event.id}`,
      tenantId,
      type: "VERANSTALTUNG",
      startAt: event.startAt,
      endAt,
      canonicalStartAt: event.startAt,
      canonicalEndAt: endAt,
      timeOverridden: false,
      title: event.title,
      teamNames,
      pitchAllocations,
      dressingRoomAllocations,
      canonicalPitchAllocations: pitchAllocations,
      canonicalDressingRoomAllocations: dressingRoomAllocations,
      pitchOverridden: false,
      dressingRoomOverridden: false,
      conflicts: [],
      eventId: event.id,
      location: event.location,
      teamSeasonId: event.teamSeasonId,
      allDay: Boolean(event.allDay),
      dressingRoomOccupancyMode: "DEFAULT",
      dressingRoomOccupancyBeforeMinutes: null,
      dressingRoomOccupancyAfterMinutes: null,
      dressingRoomResolvedBeforeMinutes: 0,
      dressingRoomResolvedAfterMinutes: 0,
    } satisfies WeekplannerVeranstaltungItem;
  });
}

function mapWeekplannerHomeMatchItems(
  homeMatches: Awaited<ReturnType<typeof listMatchcenterMatches>>,
  resourceByCode: ReadonlyMap<string, WeekplannerResourceRef>,
  overridesByKey: ReadonlyMap<string, WeekplannerResourceRef[]>,
  timeOverridesByKey: ReadonlyMap<string, TimeOverrideEntry>,
  tenantPresets: TenantDressingRoomOccupancyPresets,
  tenantMatchPolicy: TenantMatchOperationalPolicyResolved,
  tenantLogoUrl: string | null,
  teamSeasonIdByTeamAndSeason: ReadonlyMap<string, string>,
  occupancyByEventId: ReadonlyMap<
    string,
    {
      dressingRoomOccupancyMode: "DEFAULT" | "CUSTOM";
      dressingRoomBeforeMinutes: number | null;
      dressingRoomAfterMinutes: number | null;
    }
  >,
): WeekplannerMatchItem[] {
  return homeMatches.map((match) => {
    const pitchRef = resolveResourceByLegacyCode(resourceByCode, match.operational.pitchCode);
    const homeRoomRef = resolveResourceByLegacyCode(resourceByCode, match.operational.homeDressingRoomCode);
    const awayRoomRef = resolveResourceByLegacyCode(resourceByCode, match.operational.awayDressingRoomCode);

    // WEEKPLANNER-01B only supports overrides for the HOME side (Spielfeld/
    // Halle + the club's own Garderobe) — the away room is always the
    // legacy/Standardplan value, see WeekplannerMatchItem.awayDressingRoomAllocations doc comment.
    const pitch = resolveEffectiveAllocation(
      overridesByKey,
      planOverrideKey("MATCH", match.id, "PITCH_HALL"),
      pitchRef ? [pitchRef] : [],
    );
    const dressingRoom = resolveEffectiveAllocation(
      overridesByKey,
      planOverrideKey("MATCH", match.id, "DRESSING_ROOM"),
      homeRoomRef ? [homeRoomRef] : [],
    );
    const canonicalStartAt = new Date(match.startAt);
    const canonicalEndAt = resolveMatchOperationalInterval(
      matchTimingToOperationalInput(
        {
          startAt: match.startAt,
          endAt: match.endAt,
          operationalEndAtOverride: match.operationalEndAtOverride,
        },
        tenantMatchPolicy,
      ),
    ).endAt;
    const time = resolveEffectiveTime(
      timeOverridesByKey,
      planTimeOverrideKey("MATCH", match.id),
      canonicalStartAt,
      canonicalEndAt,
    );

    const persistence = occupancyByEventId.get(match.id) ?? {
      dressingRoomOccupancyMode: "DEFAULT" as const,
      dressingRoomBeforeMinutes: null,
      dressingRoomAfterMinutes: null,
    };

    const homeDisplayName = resolveMatchcenterCompactSideName(match.home);
    const awayDisplayName = resolveMatchcenterCompactSideName(match.away);

    const base = {
      id: `match:${match.id}`,
      tenantId: match.tenantId,
      type: "MATCH" as const,
      startAt: time.startAt,
      endAt: time.endAt,
      canonicalStartAt: time.canonicalStartAt,
      canonicalEndAt: time.canonicalEndAt,
      timeOverridden: time.overridden,
      title: match.title,
      teamNames: [homeDisplayName],
      opponentName: awayDisplayName,
      eventSource: match.source.eventSource,
      homeSide: {
        displayName: homeDisplayName,
        logoUrl: resolveClubIdentityLogoUrl(match.home, tenantLogoUrl),
        isOwnTeam: match.home.isOwnTeam,
        canonicalTeamId: match.home.canonicalTeamId,
        canonicalTeamName: match.home.canonicalTeamName,
        canonicalTeamShortName: match.home.canonicalTeamShortName ?? null,
        externalLogoUrl: match.home.externalLogoUrl ?? null,
      },
      awaySide: {
        displayName: awayDisplayName,
        logoUrl: resolveClubIdentityLogoUrl(match.away, tenantLogoUrl),
        isOwnTeam: match.away.isOwnTeam,
        canonicalTeamId: match.away.canonicalTeamId,
        canonicalTeamName: match.away.canonicalTeamName,
        canonicalTeamShortName: match.away.canonicalTeamShortName ?? null,
        externalLogoUrl: match.away.externalLogoUrl ?? null,
      },
      homeAway: "HOME" as const,
      eventId: match.id,
      teamSeasonId: resolveWeekplannerMatchTeamSeasonId(match, teamSeasonIdByTeamAndSeason),
      competitionLabel: match.competitionLabel,
      venueLabel: match.location,
      kickoffKnown: match.kickoffKnown,
      matchStatus: match.status,
      pitchAllocations: pitch.allocations,
      dressingRoomAllocations: dressingRoom.allocations,
      canonicalPitchAllocations: pitchRef ? [pitchRef] : [],
      canonicalDressingRoomAllocations: homeRoomRef ? [homeRoomRef] : [],
      pitchOverridden: pitch.overridden,
      dressingRoomOverridden: dressingRoom.overridden,
      awayDressingRoomAllocations: awayRoomRef ? [awayRoomRef] : [],
      publicationVisibility: match.visibility,
      conflicts: [],
    };

    return enrichWeekplannerItemDressingRoomOccupancy(
      base as unknown as WeekplannerMatchItem,
      "MATCH",
      tenantPresets,
      {
        mode: persistence.dressingRoomOccupancyMode,
        beforeMinutes: persistence.dressingRoomBeforeMinutes,
        afterMinutes: persistence.dressingRoomAfterMinutes,
      },
    );
  });
}

async function findWeekplannerHomeMatches(
  tenantId: string,
  from: Date,
  to: Date,
  resourceByCode: ReadonlyMap<string, WeekplannerResourceRef>,
  overridesByKey: ReadonlyMap<string, WeekplannerResourceRef[]>,
  timeOverridesByKey: ReadonlyMap<string, TimeOverrideEntry>,
  tenantPresets: TenantDressingRoomOccupancyPresets,
  tenantMatchPolicy: TenantMatchOperationalPolicyResolved,
  tenantLogoUrl: string | null,
): Promise<WeekplannerMatchItem[]> {
  const database = prisma as unknown as MatchcenterQueryDatabase;
  const matches = await listMatchcenterMatches(database, {
    tenantId,
    from,
    to,
    matchOperationalPolicy: tenantMatchPolicy,
  });

  const homeMatches = matches.filter(
    (match) => !isAwayHomeAway(match.homeAway) && !isCancelled(match.status),
  );

  const occupancyByEventId = await loadEventDressingRoomOccupancyMap(
    tenantId,
    homeMatches.map((match) => match.id),
  );

  const teamSeasonIdByTeamAndSeason = await loadTeamSeasonIdByTeamAndSeasonForMatches(
    tenantId,
    homeMatches,
  );

  return mapWeekplannerHomeMatchItems(
    homeMatches,
    resourceByCode,
    overridesByKey,
    timeOverridesByKey,
    tenantPresets,
    tenantMatchPolicy,
    tenantLogoUrl,
    teamSeasonIdByTeamAndSeason,
    occupancyByEventId,
  );
}

// ── Event(type=TOURNAMENT) → WeekplannerTournamentItem (HOME only) ──────────

function collectTournamentTeamSeasonIds(
  tournament: Awaited<ReturnType<typeof listTournaments>>[number],
  teamSeasonIdByTeamId: ReadonlyMap<string, string>,
): string[] {
  const ids = new Set<string>();
  if (tournament.teamSeasonId) ids.add(tournament.teamSeasonId);
  for (const participant of tournament.participants) {
    if (participant.kind !== "TEAM") continue;
    const teamId = participant.team?.id;
    if (!teamId) continue;
    const teamSeasonId = teamSeasonIdByTeamId.get(teamId);
    if (teamSeasonId) ids.add(teamSeasonId);
  }
  return [...ids];
}

async function loadTeamSeasonIdByTeamIdForTournaments(
  tenantId: string,
  tournaments: Awaited<ReturnType<typeof listTournaments>>,
): Promise<Map<string, string>> {
  const seasonIds = new Set<string>();
  const teamIds = new Set<string>();
  for (const tournament of tournaments) {
    if (tournament.season?.id) seasonIds.add(tournament.season.id);
    for (const participant of tournament.participants) {
      if (participant.kind === "TEAM" && participant.team?.id) {
        teamIds.add(participant.team.id);
      }
    }
  }
  if (seasonIds.size === 0 || teamIds.size === 0) return new Map();

  const rows = await prisma.teamSeason.findMany({
    where: {
      seasonId: { in: [...seasonIds] },
      teamId: { in: [...teamIds] },
      team: { tenantId },
    },
    select: { id: true, teamId: true },
  });
  return new Map(rows.map((row) => [row.teamId, row.id]));
}

function mapWeekplannerHomeTournamentItems(
  homeTournaments: Awaited<ReturnType<typeof listTournaments>>,
  overridesByKey: ReadonlyMap<string, WeekplannerResourceRef[]>,
  timeOverridesByKey: ReadonlyMap<string, TimeOverrideEntry>,
  tenantPresets: TenantDressingRoomOccupancyPresets,
  teamSeasonIdByTeamId: ReadonlyMap<string, string>,
  occupancyByEventId: ReadonlyMap<
    string,
    {
      dressingRoomOccupancyMode: "DEFAULT" | "CUSTOM";
      dressingRoomBeforeMinutes: number | null;
      dressingRoomAfterMinutes: number | null;
    }
  >,
): WeekplannerTournamentItem[] {
  return homeTournaments.map((tournament) => {
    const canonicalStartAt = new Date(tournament.startAt);
    const canonicalEndAt = tournament.endAt ? new Date(tournament.endAt) : canonicalStartAt;
    const time = resolveEffectiveTime(
      timeOverridesByKey,
      planTimeOverrideKey("TOURNAMENT", tournament.id),
      canonicalStartAt,
      canonicalEndAt,
    );

    const ownTeamNames = tournament.participants
      .filter((participant) => participant.kind === "TEAM")
      .map((participant) => participant.displayName);

    const standardplanPitch = tournament.resourceAllocations.map((allocation) => ({
      facilityResourceId: allocation.facilityResourceId,
      facilityId: allocation.facilityId,
      code: allocation.facilityResourceCode,
      name: allocation.facilityResourceName,
      facilityName: allocation.facilityName,
      occupancyBeforeMinutes: 0,
      occupancyAfterMinutes: 0,
    }));
    const pitch = resolveEffectiveAllocation(
      overridesByKey,
      planOverrideKey("TOURNAMENT", tournament.id, "PITCH_HALL"),
      standardplanPitch,
    );

    const persistence = occupancyByEventId.get(tournament.id) ?? {
      dressingRoomOccupancyMode: "DEFAULT" as const,
      dressingRoomBeforeMinutes: null,
      dressingRoomAfterMinutes: null,
    };

    const base = {
      id: `tournament:${tournament.id}`,
      tenantId: tournament.tenantId,
      type: "TOURNAMENT" as const,
      startAt: time.startAt,
      endAt: time.endAt,
      canonicalStartAt: time.canonicalStartAt,
      canonicalEndAt: time.canonicalEndAt,
      timeOverridden: time.overridden,
      title: tournament.title,
      organizerName: tournament.organizerName,
      organizerLogoUrl: tournament.organizerLogoUrl,
      organizerExternalClubId: tournament.organizerExternalClubId,
      teamNames: ownTeamNames,
      teamSeasonIds: collectTournamentTeamSeasonIds(tournament, teamSeasonIdByTeamId),
      homeAway: "HOME" as const,
      eventId: tournament.id,
      pitchAllocations: pitch.allocations,
      dressingRoomAllocations: [],
      canonicalPitchAllocations: standardplanPitch,
      canonicalDressingRoomAllocations: [],
      pitchOverridden: pitch.overridden,
      dressingRoomOverridden: false,
      participantAllocations: tournament.participants.map((participant) => {
        const standardplanParticipantDressingRoom = participant.dressingRoomAllocations.map((allocation) => ({
          facilityResourceId: allocation.facilityResourceId,
          facilityId: allocation.facilityId,
          code: allocation.facilityResourceCode,
          name: allocation.facilityResourceName,
          facilityName: allocation.facilityName,
          occupancyBeforeMinutes: 0,
          occupancyAfterMinutes: 0,
        }));
        const dressingRoom = resolveEffectiveAllocation(
          overridesByKey,
          planOverrideKey("TOURNAMENT", tournament.id, "DRESSING_ROOM", participant.id),
          standardplanParticipantDressingRoom,
        );

        return {
          participantId: participant.id,
          participantLabel: participant.displayName,
          dressingRoomAllocations: dressingRoom.allocations,
          canonicalDressingRoomAllocations: standardplanParticipantDressingRoom,
          dressingRoomOverridden: dressingRoom.overridden,
        };
      }),
      conflicts: [],
    };

    return enrichWeekplannerItemDressingRoomOccupancy(
      base as unknown as WeekplannerTournamentItem,
      "TOURNAMENT",
      tenantPresets,
      {
        mode: persistence.dressingRoomOccupancyMode,
        beforeMinutes: persistence.dressingRoomBeforeMinutes,
        afterMinutes: persistence.dressingRoomAfterMinutes,
      },
    );
  });
}

async function findWeekplannerHomeTournaments(
  tenantId: string,
  from: Date,
  to: Date,
  overridesByKey: ReadonlyMap<string, WeekplannerResourceRef[]>,
  timeOverridesByKey: ReadonlyMap<string, TimeOverrideEntry>,
  tenantPresets: TenantDressingRoomOccupancyPresets,
): Promise<WeekplannerTournamentItem[]> {
  const tournaments = await listTournaments(tenantId, {
    overlapsWindow: { from, to },
  });

  const homeTournaments = tournaments.filter((tournament) => {
    if (tournament.homeAway !== "HOME") return false;
    if (isCancelled(tournament.status)) return false;
    return true;
  });

  const occupancyByEventId = await loadEventDressingRoomOccupancyMap(
    tenantId,
    homeTournaments.map((tournament) => tournament.id),
  );

  const teamSeasonIdByTeamId = await loadTeamSeasonIdByTeamIdForTournaments(
    tenantId,
    homeTournaments,
  );

  return mapWeekplannerHomeTournamentItems(
    homeTournaments,
    overridesByKey,
    timeOverridesByKey,
    tenantPresets,
    teamSeasonIdByTeamId,
    occupancyByEventId,
  );
}

async function findWeekplannerVeranstaltungen(
  tenantId: string,
  from: Date,
  to: Date,
  resourceByCode: ReadonlyMap<string, WeekplannerResourceRef>,
): Promise<WeekplannerVeranstaltungItem[]> {
  const events = await fetchWeekplannerVeranstaltungEvents(tenantId, from, to);
  return mapWeekplannerVeranstaltungEvents(tenantId, events, resourceByCode);
}

// ── Public API ────────────────────────────────────────────────────────────

/**
 * Assembles the full canonical Weekplanner week: TrainingSessions +
 * HOME matches + HOME tournaments, tenant-scoped, day-bucketed,
 * chronologically ordered, and annotated with resource-conflict
 * ("⚠ Doppelbelegung") indicators.
 *
 * WEEKPLANNER-01B: when `planId` is provided, every item's Spielfeld/Halle
 * and Garderobe allocations resolve to that WeekplannerPlan's EFFECTIVE
 * allocation (its own override, else the Standardplan default) — see the
 * module doc comment. Omitting `planId` (or passing a value that does not
 * resolve to any override rows for this tenant) is byte-for-byte identical
 * to WEEKPLANNER-01A: the Standardplan.
 */
export async function getWeekplannerWeek(
  tenantId: string,
  window: WeekplannerWindow,
  planId?: string,
  availabilityZone?: string,
): Promise<WeekplannerWeek> {
  return runWithWeekQueryProfile(async () => {
    resetWeekQueryProfileQueryCounter();
    const perfTimer = isScePerfTimingEnabled() ? createAdminServerTimer("weekplanner/data") : null;
    const sessionBounds = weekplannerSessionDateBounds(window.days);
    const database = prisma as unknown as MatchcenterQueryDatabase;

    beginWeekQueryParallelGroup();

    const tenantMatchPolicyPromise = profileWeekQueryOperation(
      "tenant_match_policy",
      () => getTenantMatchOperationalPolicyCached(tenantId),
      { requiredInitial: true },
    );

    const planContextPromise = profileWeekQueryOperation(
      "plan_policy_prefetch",
      () =>
        Promise.all([
          findWeekplannerPlanOverrides(tenantId, planId),
          findWeekplannerPlanTimeOverrides(tenantId, planId),
          resolveWeekplannerPlanBaselineMode(tenantId, planId),
          getTenantDressingRoomOccupancyPresetsCached(tenantId),
          tenantMatchPolicyPromise,
          getTenantClubCrestUrlCached(tenantId),
        ]),
      { requiredInitial: true },
    );

    const sessionsPromise = sessionBounds
      ? profileWeekQueryOperation(
          "training_sessions",
          () =>
            listTrainingSessionsForWeekplanner(tenantId, {
              dateFrom: sessionBounds.dateFrom,
              dateTo: sessionBounds.dateTo,
            }),
          { rowCount: (rows) => rows.length, requiredInitial: true },
        )
      : Promise.resolve([] as WeekplannerTrainingSessionListItem[]);

    const trainingItemsPromise = profileWeekQueryOperation(
      "training_allocations",
      () =>
        Promise.all([planContextPromise, sessionsPromise]).then(
          ([[overridesByKey, timeOverridesByKey, , tenantPresets], sessions]) =>
            buildWeekplannerTrainingItemsFromSessions(
              tenantId,
              sessions,
              overridesByKey,
              timeOverridesByKey,
              tenantPresets,
            ),
        ),
      { rowCount: (rows) => rows.length, requiredInitial: true },
    );

    const resourceByCodePromise = profileWeekQueryOperation(
      "facilities",
      () => findFacilityResourceCodeMap(tenantId),
      { requiredInitial: true },
    );

    const matchesPromise = profileWeekQueryOperation(
      "matches",
      () =>
        listMatchcenterMatches(database, {
          tenantId,
          from: window.from,
          to: window.to,
          matchOperationalPolicyPromise: tenantMatchPolicyPromise,
        }),
      { rowCount: (rows) => rows.length, requiredInitial: true },
    );

    const tournamentsPromise = profileWeekQueryOperation(
      "tournaments",
      () =>
        listTournaments(tenantId, {
          overlapsWindow: { from: window.from, to: window.to },
        }),
      { rowCount: (rows) => rows.length, requiredInitial: true },
    );

    const veranstaltungEventsPromise = profileWeekQueryOperation(
      "events_veranstaltung",
      () => fetchWeekplannerVeranstaltungEvents(tenantId, window.from, window.to),
      { rowCount: (rows) => rows.length, requiredInitial: true },
    );

    const occupancyByEventIdPromise = profileWeekQueryOperation(
      "match_dressing_occupancy",
      () =>
        Promise.all([matchesPromise, tournamentsPromise]).then(([matchSummaries, tournamentDtos]) => {
          const homeMatches = matchSummaries.filter(
            (match) => !isAwayHomeAway(match.homeAway) && !isCancelled(match.status),
          );
          const homeTournaments = tournamentDtos.filter((tournament) => {
            if (tournament.homeAway !== "HOME") return false;
            if (isCancelled(tournament.status)) return false;
            return true;
          });
          return loadEventDressingRoomOccupancyMap(tenantId, [
            ...homeMatches.map((match) => match.id),
            ...homeTournaments.map((tournament) => tournament.id),
          ]);
        }),
      { rowCount: (map) => map.size, requiredInitial: true },
    );

    const [
      [overridesByKey, timeOverridesByKey, baselineMode, tenantPresets, tenantMatchPolicy, tenantClubCrestUrl],
      resourceByCode,
      trainingItems,
      matchSummaries,
      tournamentDtos,
      veranstaltungEvents,
      occupancyByEventId,
    ] = await Promise.all([
      planContextPromise,
      resourceByCodePromise,
      trainingItemsPromise,
      matchesPromise,
      tournamentsPromise,
      veranstaltungEventsPromise,
      occupancyByEventIdPromise,
    ]);

    endWeekQueryParallelGroup();
    const tenantLogoUrl = tenantClubCrestUrl ?? null;
    perfTimer?.mark("parallel-domain-reads");

    const homeMatches = matchSummaries.filter(
      (match) => !isAwayHomeAway(match.homeAway) && !isCancelled(match.status),
    );
    const homeTournaments = tournamentDtos.filter((tournament) => {
      if (tournament.homeAway !== "HOME") return false;
      if (isCancelled(tournament.status)) return false;
      return true;
    });

    const teamSeasonIdByTeamAndSeason = await loadTeamSeasonIdByTeamAndSeasonForMatches(
      tenantId,
      homeMatches,
    );

    const matchItems = mapWeekplannerHomeMatchItems(
      homeMatches,
      resourceByCode,
      overridesByKey,
      timeOverridesByKey,
      tenantPresets,
      tenantMatchPolicy,
      tenantLogoUrl,
      teamSeasonIdByTeamAndSeason,
      occupancyByEventId,
    );

    const teamSeasonIdByTeamId = await loadTeamSeasonIdByTeamIdForTournaments(
      tenantId,
      homeTournaments,
    );

    const tournamentItems = mapWeekplannerHomeTournamentItems(
      homeTournaments,
      overridesByKey,
      timeOverridesByKey,
      tenantPresets,
      teamSeasonIdByTeamId,
      occupancyByEventId,
    );

    const veranstaltungItems = mapWeekplannerVeranstaltungEvents(
      tenantId,
      veranstaltungEvents,
      resourceByCode,
    );

    perfTimer?.mark("activity-mapping");
    perfTimer?.mark(`trainings:${trainingItems.length}`);
    perfTimer?.mark(`matches:${matchItems.length}`);
    perfTimer?.mark(`tournaments:${tournamentItems.length}`);
    perfTimer?.mark(`events:${veranstaltungItems.length}`);

    let items: WeekplannerItem[] = [
      ...trainingItems,
      ...matchItems,
      ...tournamentItems,
      ...veranstaltungItems,
    ];

    if (baselineMode === "empty") {
      const activitiesWithOverrides = collectActivitiesWithOverrides(overridesByKey, timeOverridesByKey);
      items = filterItemsForEmptyBaseline(items, activitiesWithOverrides);
    }

    const week = await profileWeekQueryOperation(
      "week_transform",
      async () =>
        buildWeekplannerWeek({
          timeZone: availabilityZone,
          skipConflictAnnotation: !!availabilityZone,
          occupancyOnly: !!availabilityZone,
          items,
          days: window.days,
          weekNumberLabel: formatWeekNumberLabel(window.days),
          rangeLabel: formatWeekRangeLabel(window.days),
          param: window.param,
          previousParam: window.previousParam,
          nextParam: window.nextParam,
        }),
      { sequential: true, requiredInitial: true },
    );
    perfTimer?.mark("week-model-conflicts");

    const profileReport = getWeekQueryProfileReport();
    if (profileReport && isScePerfTimingEnabled()) {
      console.info("[sce-perf:week-query-profile]\n" + formatWeekQueryProfileTable(profileReport));
      console.info(
        `[sce-perf:week-query-profile] TOTAL_WALL_MS=${profileReport.totalWallMs.toFixed(1)} ` +
          `TOTAL_DB_QUERIES=${profileReport.totalDbQueries} ` +
          `PARALLEL_GROUPS=${profileReport.parallelGroups}`,
      );
    }

    if (perfTimer) {
      logAdminServerTiming(perfTimer.finish());
    }

    return week;
  });
}

/**
 * DAYPLANNER-01A — Day Planning is explicitly NOT a second planning engine
 * (see product spec's "CORE ARCHITECTURAL RULE"): it is a ONE-DAY
 * operational projection of the exact same effective planning state
 * Weekplanner already resolves.
 *
 * This function therefore does not re-implement any query/resolution
 * logic — it narrows `getWeekplannerWeek()`'s window to a single day and
 * returns that one day's already fully-resolved bucket (canonical
 * TrainingSession/Match/Tournament items, layered with the SAME
 * WeekplannerPlan's resource + time overrides, conflict-annotated,
 * chronologically sorted). For the same tenant + activity + planId,
 * Weekplanner and Day Planning are therefore guaranteed byte-for-byte
 * identical on effective time/resources — there is no separate code path
 * that could drift.
 *
 * Bucketing (view-model.ts#buildWeekplannerWeek) buckets by each item's
 * EFFECTIVE start (plan override, if any, else canonical) — an activity
 * belongs to `window.date` according to its effective time under the
 * selected plan, not its canonical time. A time override can never move an
 * activity to a different Europe/Zurich calendar day in the first place
 * (see lib/weekplanner/plan-service.ts#requireSameCalendarDay), so
 * fetching each canonical source by its own canonical-day window (exactly
 * as Weekplanner does per day) can never miss an activity that only
 * "moved days" due to an override.
 */
export async function getWeekplannerDay(
  tenantId: string,
  window: WeekplannerDayWindow,
  planId?: string,
): Promise<WeekplannerDay> {
  const week = await getWeekplannerWeek(
    tenantId,
    {
      from: window.from,
      to: window.to,
      days: [window.date],
      param: window.param,
      previousParam: window.previousParam,
      nextParam: window.nextParam,
    },
    planId,
  );
  return week.days[0];
}
