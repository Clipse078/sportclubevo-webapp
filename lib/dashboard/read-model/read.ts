import { prisma } from "@/lib/db/prisma";
import type { PermissionKey } from "@/lib/permissions/permissions";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import {
  filterProgrammeItemsToRange,
  buildProgrammeFeedGroups,
} from "@/lib/personal-agenda/programme-feed-groups";
import { resolvePersonalProgrammeRange } from "@/lib/personal-agenda/programme-range";
import {
  resolvePersonalProgrammeMonthGridRange,
  shiftMonthParam,
} from "@/lib/calendar/month-grid";
import { formatMonthParam } from "@/lib/personal-agenda/calendar-range";
import type { PersonalCommandCenterData } from "@/lib/dashboard/personal-command-center";
import {
  logSceHotfixLogin01Step,
  logSceHotfixLogin01StepDone,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";
import { applyLiveAuthorizationToProjection } from "./apply-live-authorization";
import { parsePersonalDashboardReadModelPayload } from "./payload-codec";
import {
  PERSONAL_DASHBOARD_READ_MODEL_MAX_AGE_MS,
  PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
} from "./constants";
import { schedulePersonalDashboardReadModelRebuild } from "./invalidate";
import { rebuildPersonalDashboardReadModel } from "./rebuild";
import type { PersonalDashboardReadModelPayloadV1 } from "./types";
import {
  enrichPersonalProgrammeItemsTenantBranding,
  loadTenantProgrammeBranding,
  personalProgrammeMeetingItemMissingTenantBranding,
} from "@/lib/personal-agenda/tenant-programme-branding";
import { filterMeetingProgrammeItemsForLiveActor } from "@/lib/personal-agenda/meeting-projection-access";
import { filterTrainingProgrammeItemsForLiveActor } from "@/lib/personal-agenda/live-training-programme-access";
import { filterMatchProgrammeItemsForLiveActor } from "@/lib/programme-engine/person-match-relevance";
import { filterTournamentProgrammeItemsForLiveActor } from "@/lib/programme-engine/person-tournament-relevance";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { resolvePersonalContext, resolvePersonalContextFresh } from "@/lib/dashboard/personal-context";
import { personalScopeFingerprint } from "./personal-scope-fingerprint";
import { loadLivePersonalParticipationScope } from "./personal-participation-scope";

function personalProgrammeItemHasLegacyEnglishMeetingLabel(
  item: PersonalDashboardReadModelPayloadV1["programme"]["items"][number],
): boolean {
  if (item.sourceType !== "MEETING") return false;
  const label = item.typeLabel?.trim().toLowerCase();
  if (label === "meeting" || label === "meeting · teilnehmer") return true;
  const canonical = item.canonicalPresentation;
  if (
    canonical &&
    typeof canonical === "object" &&
    "kind" in canonical &&
    canonical.kind === "MEETING" &&
    "typeLabel" in canonical
  ) {
    const canonicalLabel = String(canonical.typeLabel).trim().toLowerCase();
    return canonicalLabel === "meeting";
  }
  return false;
}

export function personalDashboardPayloadNeedsPresentationRefresh(
  payload: PersonalDashboardReadModelPayloadV1,
): boolean {
  return (
    payload.v < PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION ||
    payload.programme.items.some(
      (item) => !item.activityPresentation && !item.canonicalPresentation,
    ) ||
    payload.programme.items.some(item => item.sourceType === "MATCH" && !item.matchScopeProof) ||
    payload.programme.items.some(personalProgrammeItemHasLegacyEnglishMeetingLabel) ||
    payload.programme.items.some(personalProgrammeMeetingItemMissingTenantBranding)
  );
}

export type PersonalDashboardProjectionReadResult =
  | { status: "hit"; data: PersonalCommandCenterData; projectionAgeMs: number }
  | {
      status: "stale";
      data: PersonalCommandCenterData;
      projectionAgeMs: number;
    }
  | { status: "miss"; reason: "not_found" | "invalid_payload" | "tenant_mismatch" | "scope_changed" | "scope_unverified" };

const emptyPersonalAttention = {
  authorized: false,
  items: [],
  totalCount: 0,
  viewAllHref: null,
};

export function buildDegradedPersonalCommandCenterData(args: {
  fmtCfg: TenantFormatConfig;
  calendarMonthParam?: string | null;
  now?: Date;
}): PersonalCommandCenterData {
  const now = args.now ?? new Date();
  const timeZone = args.fmtCfg.timezone ?? "Europe/Zurich";
  const locale = args.fmtCfg.locale ?? "de-CH";
  const monthGrid = resolvePersonalProgrammeMonthGridRange({
    monthParam: args.calendarMonthParam ?? formatMonthParam(now),
    timeZone,
    now,
  });
  const feedRange = resolvePersonalProgrammeRange({ timeZone, now });
  const monthParam = monthGrid.monthWindow.param;

  return {
    calendarMonthParam: monthParam,
    calendarNavigation: {
      previousMonthHref: `/dashboard?monat=${shiftMonthParam(monthParam, -1)}`,
      nextMonthHref: `/dashboard?monat=${shiftMonthParam(monthParam, 1)}`,
      todayHref: `/dashboard?monat=${formatMonthParam(new Date())}`,
    },
    programmeItems: [],
    programmeFeedItems: [],
    programmeFeedGroups: buildProgrammeFeedGroups({
      items: [],
      timeZone,
      locale,
      now,
    }),
    programmeSupported: false,
    programmeFeedRange: feedRange,
    personalAttention: emptyPersonalAttention,
    personalTasksAvailable: false,
    personalTaskCount: null,
    personalTaskPreview: [],
    newsItems: [],
    activitySources: [],
  };
}

export async function readPersonalDashboardProjection(args: {
  tenantId: string;
  userId: string;
  permissionKeys: readonly PermissionKey[];
  fmtCfg: TenantFormatConfig;
  calendarMonthParam?: string | null;
  now?: Date;
}): Promise<PersonalDashboardProjectionReadResult> {
  const trace = sceHotfixLogin01TraceEnabled();
  if (trace) {
    logSceHotfixLogin01Step("dashboard-projection-read");
  }

  try {
    let row = await prisma.personalDashboardReadModel.findUnique({
      where: {
        tenantId_userId: {
          tenantId: args.tenantId,
          userId: args.userId,
        },
      },
    });

    if (!row || row.tenantId !== args.tenantId || row.userId !== args.userId) {
      return { status: "miss", reason: row ? "tenant_mismatch" : "not_found" };
    }

    let payload = parsePersonalDashboardReadModelPayload(row.payloadJson);
    if (!payload) {
      return { status: "miss", reason: "invalid_payload" };
    }

    // Older projections have no verifiable scope. Never expose their stored
    // content, even when still within the freshness window. The existing miss
    // path can rebuild; no fallback to the unverified payload.
    if (payload.v !== PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION || !payload.scopeHints.currentScopeFingerprint) {
      return { status: "miss", reason: "scope_unverified" };
    }
    let currentFingerprint: string;
    let context: Awaited<ReturnType<typeof resolvePersonalContext>>;
    try {
      context = await resolvePersonalContext({ tenantId: args.tenantId, userId: args.userId });
      if (!context.hasActiveTenantMembership) return { status: "miss", reason: "scope_changed" };
      const participationScope = await loadLivePersonalParticipationScope(context);
      if (!participationScope) return { status: "miss", reason: "scope_changed" };
      currentFingerprint = personalScopeFingerprint(context, args.permissionKeys, participationScope);
    } catch {
      return { status: "miss", reason: "scope_unverified" };
    }
    if (payload.scopeHints.currentScopeFingerprint !== currentFingerprint) {
      return { status: "miss", reason: "scope_changed" };
    }

    let needsPresentationRefresh = personalDashboardPayloadNeedsPresentationRefresh(payload);

    if (needsPresentationRefresh) {
      try {
        await rebuildPersonalDashboardReadModel({
          tenantId: args.tenantId,
          userId: args.userId,
          fmtCfg: args.fmtCfg,
          calendarMonthParam: args.calendarMonthParam,
          now: args.now,
        });
        const refreshedRow = await prisma.personalDashboardReadModel.findUnique({
          where: {
            tenantId_userId: {
              tenantId: args.tenantId,
              userId: args.userId,
            },
          },
        });
        if (refreshedRow) {
          if (refreshedRow.tenantId !== args.tenantId || refreshedRow.userId !== args.userId) {
            return { status: "miss", reason: "tenant_mismatch" };
          }
          row = refreshedRow;
          const refreshedPayload = parsePersonalDashboardReadModelPayload(row.payloadJson);
          if (refreshedPayload) {
            if (refreshedPayload.v !== PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION || refreshedPayload.scopeHints.currentScopeFingerprint !== currentFingerprint) {
              return { status: "miss", reason: "scope_changed" };
            }
            payload = refreshedPayload;
            needsPresentationRefresh =
              personalDashboardPayloadNeedsPresentationRefresh(payload);
          }
        }
      } catch (error) {
        console.error(
          "[personal-dashboard-read-model] synchronous presentation rebuild failed",
          {
            tenantId: args.tenantId,
            userId: args.userId,
            message: error instanceof Error ? error.message : "unknown",
          },
        );
      }
    }

    const projectionAgeMs = Date.now() - row.updatedAt.getTime();
    const ageStale = projectionAgeMs > PERSONAL_DASHBOARD_READ_MODEL_MAX_AGE_MS;
    const isStale = ageStale || needsPresentationRefresh;

    if (ageStale) {
      void schedulePersonalDashboardReadModelRebuild({
        tenantId: args.tenantId,
        userId: args.userId,
      });
    }

    const now = args.now ?? new Date();
    const timeZone = args.fmtCfg.timezone ?? "Europe/Zurich";
    const locale = args.fmtCfg.locale ?? "de-CH";
    const monthGrid = resolvePersonalProgrammeMonthGridRange({
      monthParam: args.calendarMonthParam ?? formatMonthParam(now),
      timeZone,
      now,
    });
    const feedRange = resolvePersonalProgrammeRange({ timeZone, now });
    const monthParam = monthGrid.monthWindow.param;

    let visibilitySafeProgrammeItems: PersonalDashboardReadModelPayloadV1["programme"]["items"];
    try {
      // The branding enrichment and general meeting actor are exclusively
      // used for meeting cards. Avoid those reads for a sporting-only or empty
      // dashboard; meeting scope is never skipped when a meeting is present.
      let meetingSafeProgrammeItems = payload.programme.items;
      if (meetingSafeProgrammeItems.some(item => item.sourceType === "MEETING")) {
        const [tenantBranding, visibilityActor] = await Promise.all([
          loadTenantProgrammeBranding(args.tenantId),
          getActorContext({ id: args.userId, roleKeys: [], permissionKeys: [...args.permissionKeys] }, args.tenantId),
        ]);
        meetingSafeProgrammeItems = await filterMeetingProgrammeItemsForLiveActor(
          enrichPersonalProgrammeItemsTenantBranding(meetingSafeProgrammeItems, tenantBranding),
          visibilityActor,
        );
      }
      const trainingSafe = await filterTrainingProgrammeItemsForLiveActor(
        meetingSafeProgrammeItems, context, args.permissionKeys,
      );
      const matchSafe = await filterMatchProgrammeItemsForLiveActor(trainingSafe, context, args.permissionKeys);
      if (matchSafe.length < trainingSafe.length && !ageStale) {
        // Recover changed but still authorised fixtures through the existing
        // deduplicated rebuild; never display the old card in the meantime.
        void schedulePersonalDashboardReadModelRebuild({ tenantId: args.tenantId, userId: args.userId });
      }
      visibilitySafeProgrammeItems = await filterTournamentProgrammeItemsForLiveActor(
        matchSafe, context, args.permissionKeys,
      );
    } catch {
      return { status: "miss", reason: "scope_unverified" };
    }
    const hydratedPayload: PersonalDashboardReadModelPayloadV1 = {
      ...payload,
      programme: {
        ...payload.programme,
        items: visibilitySafeProgrammeItems,
      },
    };

    const authorized = applyLiveAuthorizationToProjection({
      tenantId: args.tenantId,
      userId: args.userId,
      permissionKeys: args.permissionKeys,
      payload: hydratedPayload,
    });

    const programmeFeedItems = filterProgrammeItemsToRange(
      authorized.programmeItems,
      feedRange,
    );
    const programmeFeedGroups = buildProgrammeFeedGroups({
      items: programmeFeedItems,
      timeZone,
      locale,
      now,
    });

    const data: PersonalCommandCenterData = {
      calendarMonthParam: monthParam,
      calendarNavigation: {
        previousMonthHref: `/dashboard?monat=${shiftMonthParam(monthParam, -1)}`,
        nextMonthHref: `/dashboard?monat=${shiftMonthParam(monthParam, 1)}`,
        todayHref: `/dashboard?monat=${formatMonthParam(new Date())}`,
      },
      programmeItems: authorized.programmeItems,
      programmeFeedItems,
      programmeFeedGroups,
      programmeSupported: authorized.programmeSupported,
      programmeFeedRange: feedRange,
      personalAttention: authorized.personalWork.attention,
      personalTasksAvailable: authorized.personalWork.tasks.authorized,
      personalTaskCount: authorized.personalWork.tasks.count,
      personalTaskPreview: authorized.personalWork.tasks.preview,
      newsItems: [],
      activitySources: [],
    };

    // Recheck after awaited hydration (including failed presentation refresh).
    // A stale payload is never a fallback across a family, trainer or org scope change.
    try {
      const liveScope = await loadLivePersonalParticipationScope(context);
      if (!liveScope || personalScopeFingerprint(context, args.permissionKeys, liveScope) !== currentFingerprint) {
        return { status: "miss", reason: "scope_changed" };
      }
      const liveContext = await resolvePersonalContextFresh(context);
      if (!liveContext.hasActiveTenantMembership || personalScopeFingerprint(liveContext, args.permissionKeys, liveScope) !== currentFingerprint) {
        return { status: "miss", reason: "scope_changed" };
      }
    } catch {
      return { status: "miss", reason: "scope_unverified" };
    }

    if (isStale) {
      return { status: "stale", projectionAgeMs, data };
    }
    return { status: "hit", data, projectionAgeMs };
  } finally {
    if (trace) {
      logSceHotfixLogin01StepDone("dashboard-projection-read");
    }
  }
}
