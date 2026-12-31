"use client";

/**
 * hooks/use-facility-availability.ts
 *
 * RESOURCE-AVAILABILITY-UX-01 — single shared client hook wrapping
 * GET /api/facilities/availability for BOTH allocation groups
 * (Spielfeld/Halle + Garderobe) at once.
 *
 * PLANNING-CREATION-UX-01A/-01B/-01C already introduced this exact fetch
 * shape independently inside TournamentCreateForm, TrainingSeriesCreateForm,
 * and MatchCreateForm. This hook is the "smallest shared helper" extraction
 * point for every additional (edit-mode) surface this slice wires in
 * (TrainingSessionAllocationEditor, MatchcenterDetailOperational,
 * TournamentEditForm) — new call sites use this hook instead of
 * re-duplicating the effect a fourth/fifth/sixth time.
 *
 * Neutral-state contract: while `enabled` is false or `startAt` is empty,
 * both maps are empty (no fetch happens) — callers get a clean neutral
 * selector state before a usable date/time range exists, per module spec.
 */

import { useEffect, useState } from "react";
import type { ResourceAvailabilityAnnotation } from "@/components/admin/training/FacilityResourceSelector";

type ResourceAvailabilityRow = ResourceAvailabilityAnnotation & {
  resourceId: string;
  resourceCode: string;
  conflicts?: Array<{ label: string; startAt: string; endAt: string }>;
};

function rowToAnnotation(row: ResourceAvailabilityRow): ResourceAvailabilityAnnotation {
  return {
    status: row.status,
    conflictLabel: row.conflictLabel,
    conflictStartAt: row.conflictStartAt,
    conflictEndAt: row.conflictEndAt,
    conflicts: row.conflicts,
  };
}

export type UseFacilityAvailabilityOptions = {
  /** Gate — e.g. `homeAway === "HOME"`. When false, no fetch runs and both maps are cleared. */
  enabled: boolean;
  /** Any value `new Date(...)` can parse (ISO string or a `datetime-local` input value). Empty string ⇒ neutral state. */
  startAt: string;
  endAt?: string | null;
  /** Excludes bookings belonging to this Event (Match/Tournament edit-mode self-exclusion). */
  excludeEventId?: string;
  /** Excludes this TrainingSession's own occurrence (TrainingSession edit-mode self-exclusion). */
  excludeTrainingSessionId?: string;
  /** WOCHENPLAN-2.0-01H-E2 — prospective occupancy buffers for the query window. */
  occupancyBeforeMinutes?: number;
  occupancyAfterMinutes?: number;
  /** WOCHENPLAN-2.0-01H-E2 — weekplanner plan context for effective-state availability. */
  weekplannerPlanId?: string;
  excludeWeekplannerActivityType?: "TRAINING" | "MATCH" | "TOURNAMENT";
  excludeWeekplannerActivityId?: string;
  /**
   * Which field of each availability row to key the returned maps by.
   * "id" (default) suits id-based selectors (FacilityResourceSelector).
   * "code" suits legacy string-code native <select> controls (MatchCenter).
   */
  keyBy?: "id" | "code";
};

export type FacilityAvailabilityMaps = {
  pitchAvailability: Map<string, ResourceAvailabilityAnnotation>;
  dressingRoomAvailability: Map<string, ResourceAvailabilityAnnotation>;
  /** True while a fetch is in flight (enabled + startAt set). */
  isLoading: boolean;
};

const EMPTY_AVAILABILITY_MAP = new Map<string, ResourceAvailabilityAnnotation>();

async function fetchAvailabilityGroup(
  group: "PITCH_HALL" | "DRESSING_ROOM",
  params: URLSearchParams,
  keyBy: "id" | "code",
  signal: AbortSignal,
): Promise<Map<string, ResourceAvailabilityAnnotation>> {
  try {
    const res = await fetch(`/api/facilities/availability?${params.toString()}&group=${group}`, {
      cache: "no-store",
      signal,
    });
    const data = (await res.json().catch(() => null)) as { availability?: ResourceAvailabilityRow[] } | null;
    if (!res.ok || !data?.availability) return new Map();
    return new Map(
      data.availability.map((a) => [keyBy === "code" ? a.resourceCode : a.resourceId, rowToAnnotation(a)]),
    );
  } catch {
    return new Map();
  }
}

/**
 * Live Frei/Belegt availability for the currently selected date/time,
 * reusing lib/facilities/availability-service.ts via the existing
 * GET /api/facilities/availability endpoint — never a second engine.
 */
export function useFacilityAvailability({
  enabled,
  startAt,
  endAt,
  excludeEventId,
  excludeTrainingSessionId,
  occupancyBeforeMinutes,
  occupancyAfterMinutes,
  weekplannerPlanId,
  excludeWeekplannerActivityType,
  excludeWeekplannerActivityId,
  keyBy = "id",
}: UseFacilityAvailabilityOptions): FacilityAvailabilityMaps {
  const params = new URLSearchParams({ startAt });
  if (endAt) params.set("endAt", endAt);
  if (excludeEventId) params.set("excludeEventId", excludeEventId);
  if (excludeTrainingSessionId) params.set("excludeTrainingSessionId", excludeTrainingSessionId);
  if (weekplannerPlanId) params.set("weekplannerPlanId", weekplannerPlanId);
  if (excludeWeekplannerActivityType) params.set("excludeWeekplannerActivityType", excludeWeekplannerActivityType);
  if (excludeWeekplannerActivityId) params.set("excludeWeekplannerActivityId", excludeWeekplannerActivityId);
  if (occupancyBeforeMinutes != null) params.set("occupancyBeforeMinutes", String(occupancyBeforeMinutes));
  if (occupancyAfterMinutes != null) params.set("occupancyAfterMinutes", String(occupancyAfterMinutes));

  const query = enabled && startAt ? params.toString() : null;
  // Each activated interval/plan has a distinct request token. Never expose
  // availability for a previous time range, including reactivating a field.
  const [request,setRequest] = useState({query,keyBy});
  if (request.query !== query || request.keyBy !== keyBy) {
    setRequest({query,keyBy});
  }
  const [result,setResult] = useState<{
    request: typeof request;
    pitchAvailability: FacilityAvailabilityMaps["pitchAvailability"];
    dressingRoomAvailability: FacilityAvailabilityMaps["dressingRoomAvailability"];
  } | null>(null);

  useEffect(() => {
    if (request.query === null) return;
    const controller = new AbortController();
    const queryParams = new URLSearchParams(request.query);
    void Promise.all([
      fetchAvailabilityGroup("PITCH_HALL",queryParams,request.keyBy,controller.signal),
      fetchAvailabilityGroup("DRESSING_ROOM",queryParams,request.keyBy,controller.signal),
    ]).then(([pitchAvailability,dressingRoomAvailability])=>{
      if (!controller.signal.aborted) setResult({request,pitchAvailability,dressingRoomAvailability});
    });
    return () => controller.abort();
  }, [request]);

  const current = result?.request === request ? result : null;
  return {
    pitchAvailability: current?.pitchAvailability ?? EMPTY_AVAILABILITY_MAP,
    dressingRoomAvailability: current?.dressingRoomAvailability ?? EMPTY_AVAILABILITY_MAP,
    isLoading: query !== null && current === null,
  };
}
