"use client";
import { ScheduleHeadings } from "./ScheduleHeadings";
import { ActivityIcon } from "./ActivityIcon";
import { TournamentGrid, TEAMS_PER_PAGE } from "./TournamentGrid";
import cup from "../preview/ExampleSchedule.module.css";
import {artwork,readDesign,defaultDesign} from "@/lib/infoboard/display-design";
import designStyles from "./DisplayDesign.module.css";
/**
 * components/infoboard/screen1/InfoboardScreen1.tsx
 *
 * Infoboard Screen 1 — full-screen TV event schedule board.
 *
 * Design (INFOBOARD-04B — premium dark card-based redesign):
 *   - Full dark stadium palette; dark navy header and footer.
 *   - Each event is a full-width card with three zones:
 *       LEFT ZONE   — status label (JETZT / ALS NÄCHSTES) + start time
 *       CENTER ZONE — event type, dominant team/tournament name, opponent
 *                     (logos placed beside club name for matches only)
 *       RIGHT ZONE  — destination: pitch value + dressing-room assignments
 *   - No countdown text; only JETZT / ALS NÄCHSTES.
 *   - No column dividers; card-based visual separation.
 *   - Club branding large in dark header, left side.
 *   - Clock and date in header center-right zone.
 *   - Alexa-safe zone in header far right — intentionally empty.
 *   - SportClubEvo branding in footer, not in header.
 *
 * Invariants:
 *   - Presentational component — no fetch, DB, URL parameters, or browser storage.
 *   - Live expiry filtering uses the kiosk clock so events disappear at end time
 *     without requiring a full page reload on long-running TV sessions.
 *   - No Prisma imports, no DB access.
 *   - Tenant timezone is always taken explicitly from feed.tenant.timezone.
 *   - No new Date() without an argument; no server-local or browser-local TZ.
 *   - null / undefined values are never rendered as strings.
 *   - No placeholder dashes, "Unknown", "TBD", "N/A", or empty badges.
 *   - Inputs are never mutated.
 *   - Reusable: FC Allschwil content lives only in the preview fixture.
 *   - No referee dressing-room display (Screen 1 wayfinding contract).
 *   - currentTimeIso is always supplied explicitly; never implicitly derived.
 *   - No countdown text (IN X MIN.); temporal labels are JETZT or ALS NÄCHSTES.
 */

import {
  useMemo,
  useEffect,
  useEffectEvent,
  type ReactElement,
  type ReactNode,
  type CSSProperties,
} from "react";
import type {
  InfoboardScreen1Feed,
  InfoboardScreen1Event,
  PublishingEventType,
} from "@/lib/publishing/event-types";
import type {
  InfoboardAnnouncementPresentation,
  InfoboardTeamAllocationPresentation,
  InfoboardEventPresentationExtension,
} from "./screen1-presentation-types";
import type { InfoboardMatchSidePresentation } from "@/lib/publishing/event-types";
import {
  DEFAULT_INFOBOARD_DISPLAY_THEME,
  type InfoboardDisplayTheme,
} from "@/lib/publishing/infoboard/display-theme";
import { KioskShellHeader } from "@/components/infoboard/shared/KioskShellHeader";
import type { WeatherResult } from "@/lib/weather/weather-types";
import { KioskShellFooter } from "@/components/infoboard/shared/KioskShellFooter";
import { InfoboardPageRotator } from "./InfoboardPageRotator";
import { useKioskClock } from "@/components/infoboard/kiosk-clock";
import { filterExpiredScreen1Feed } from "@/lib/publishing/infoboard/screen1-feed-expiry";
import {
  DEFAULT_SCREEN1_PRESENTATION,
  MATCH_FONT_SIZE_CSS,
  MATCH_KABINE_FONT_SIZE_CSS,
  MATCH_LOGO_SIZE_CSS,
  MATCH_PLATZ_FONT_SIZE_CSS,
  resolveScreen1PageDemandMax,
  SCREEN1_PAGE_DEMAND_MAX,
  TRAINING_FONT_SIZE_CSS,
  TRAINING_KABINE_FONT_SIZE_CSS,
  TRAINING_LOGO_SIZE_CSS,
  TRAINING_PLATZ_FONT_SIZE_CSS,
  TOURNAMENT_FONT_SIZE_CSS,
  TOURNAMENT_KABINE_FONT_SIZE_CSS,
  TOURNAMENT_LOGO_SIZE_CSS,
  TOURNAMENT_PLATZ_FONT_SIZE_CSS,
  type Screen1PresentationConfig,
} from "@/lib/infoboard/screen1-logo-settings";
import {
  resolveCardDemandScale,
  resolveCardPresentation,
  resolveTrainingCardPresentation,
  type ResolvedCardPresentation,
  type ResolvedTrainingCardPresentation,
} from "@/lib/infoboard/screen1-card-presentation";
import { paginateExpandedDisplayListWithPreferences } from "@/lib/infoboard/screen1-pagination";
import {
  resolveDisplayItemKey,
  resolveDisplayItemLabel,
} from "@/lib/infoboard/screen1-studio-keys";
import {
  EMPTY_SCREEN1_STUDIO_CONFIG,
  type Screen1StudioConfig,
} from "@/lib/infoboard/screen1-studio-types";
import {
  VenueActivityCard,
  VenueActivityIdentity,
  VenueActivityKabine,
  VenueActivityPlatz,
  VenueActivityTime,
} from "@/components/infoboard/venue-display/VenueActivityCard";
import { VenueSemanticLabel } from "@/components/infoboard/venue-display/VenueSemanticLabel";
import { venueSemanticLabelKindForEventType } from "@/lib/infoboard/venue-semantic-label";
import {
  TIME_COLUMN_BODY_ATTR,
  TIME_COLUMN_BODY_MARKER,
  TIME_COLUMN_COMPOSITION_ATTR,
  TIME_COLUMN_COMPOSITION_MARKER,
  TIME_COLUMN_HEADER_ATTR,
  TIME_COLUMN_HEADER_MARKER,
  VENUE_COLUMN_BODY_ATTR,
  VENUE_COLUMN_BODY_MARKER,
  VENUE_COLUMN_COMPOSITION_ATTR,
  VENUE_COLUMN_COMPOSITION_MARKER,
  VENUE_COLUMN_HEADER_ATTR,
  VENUE_COLUMN_HEADER_MARKER,
} from "@/lib/infoboard/venue-column-composition";
import {
  VENUE_ACTIVITY_ZONE_ATTR,
  VENUE_ACTIVITY_ZONE_CONTEXT,
  VENUE_ACTIVITY_ZONE_PRIMARY,
  VENUE_MATCH_LAYOUT_ATTR,
  VENUE_MATCH_LAYOUT_SYMMETRIC,
  VENUE_MATCH_VERSUS_ATTR,
  VENUE_TEAM_TYPOGRAPHY_ATTR,
  VENUE_TEAM_TYPOGRAPHY_PRIMARY,
  VENUE_TEAM_TYPOGRAPHY_SECONDARY,
  VENUE_ACTIVITY_COLUMN_ATTR,
  VENUE_ACTIVITY_COLUMN_MARKERS,
} from "@/lib/infoboard/venue-display-grid";
import { resolveTournamentParticipantIdentity } from "@/lib/infoboard/tournament-participant-identity";
import {
  KIOSK_SHELL_FOOTER_AMBIENT,
  KIOSK_SHELL_HEADER_AMBIENT,
  resolveKioskHeaderWelcomeSubtitle,
  resolveKioskShellThemePresentation,
  resolveVenueHeaderBrandingInput,
} from "@/lib/infoboard/kiosk-shell-presentation";
import { resolveScreen1EventMatchPresentation } from "@/lib/infoboard/screen1-match-presentation-resolver";
import {
  resolveVenueDistanceEventListCssVars,
  scaleVenueDistanceMatchLogoSize,
} from "@/lib/infoboard/venue-distance-typography";
import {
  resolveVenueDensityEventListCssVars,
  resolveVenuePresentationDensity,
  scaleVenuePresentationClamp,
  VENUE_PRESENTATION_DENSITY_ATTR,
  type VenuePresentationDensity,
} from "@/lib/infoboard/venue-presentation-density";
import {
  resolveTournamentParticipantDensity,
  resolveTournamentParticipantGrid,
  TOURNAMENT_MAX_PARTICIPANTS_PER_ROW,
  TOURNAMENT_PARTICIPANT_COLUMNS_VAR,
  TOURNAMENT_PARTICIPANT_DENSITY_ATTR,
  TOURNAMENT_PARTICIPANT_LOGO_CLAMP,
  TOURNAMENT_PARTICIPANT_NAME_CLAMP,
  tournamentParticipantDisplayRows,
  tournamentParticipantRowPattern,
} from "@/lib/infoboard/tournament-participant-density";
import {
  R11_TRAINING_IDENTITY_HORIZONTAL,
  resolveTrainingIdentityLines,
} from "@/lib/infoboard/training-identity-display";
import {
  resolveTrainingParticipantDensity,
  TRAINING_CANONICAL_IDENTITY_CREST_CLAMP,
  TRAINING_CANONICAL_TEAM_NAME_CLAMP,
  TRAINING_IDENTITY_CREST_SIZE_VAR,
  TRAINING_PARTICIPANT_CLUB_CLAMP,
  TRAINING_PARTICIPANT_DENSITY_ATTR,
  TRAINING_PARTICIPANT_PITCH_CLAMP,
  TRAINING_PARTICIPANT_ROW_GAP,
  TRAINING_ROW_COUNT_ATTR,
  TRAINING_ROW_COUNT_VAR,
  TRAINING_TEAM_NAME_SIZE_VAR,
} from "@/lib/infoboard/training-participant-density";
import { VenueActivityAmbientLayer } from "@/components/infoboard/venue-display/VenueAmbientLayer";
import {
  isInfoboardActivityAmbientKind,
  resolveActivityAmbientSrc,
} from "@/lib/infoboard/screen1-ambient-assets";
import styles from "./InfoboardScreen1.module.css";
import { DressingRoomBadges } from "./DressingRoomBadges";

export {
  resolveVenuePresentationDensity,
  VENUE_PRESENTATION_DENSITY_ATTR,
} from "@/lib/infoboard/venue-presentation-density";
export type { VenuePresentationDensity } from "@/lib/infoboard/venue-presentation-density";

// ── Public types ──────────────────────────────────────────────────────────────

export type InfoboardScreen1Branding = {
  clubLogoSrc?: string | null;
  productLogoSrc?: string | null;
  tenantPrimaryColor?: string | null;
  tenantSecondaryColor?: string | null;
};

export type InfoboardScreen1Props = {
  emptyPreview?: import("react").ReactNode;
  feed: InfoboardScreen1Feed;
  branding?: InfoboardScreen1Branding;
  /** Tenant-configurable announcement bar. Not persisted. */
  announcement?: InfoboardAnnouncementPresentation;
  /**
   * Optional presentation extensions for individual events.
   * Used to supply multi-team allocation data until a canonical feed contract
   * is added in a future Publishing Platform slice.
   */
  eventPresentation?: readonly InfoboardEventPresentationExtension[];
  /**
   * Current moment as a UTC ISO-8601 string, supplied by the caller.
   * When absent, no clock is displayed and the date falls back to
   * feed.displayDate. Never call new Date() without an argument.
   */
  currentTimeIso?: string | null;
  /** Shared kiosk-header weather. */
  weather?: WeatherResult | null;
  /**
   * Display theme (INFOBOARD-INTEGRATION-01B). Defaults to "DARK" — the
   * existing premium stadium theme — when omitted, so every existing caller
   * (previews, tests) is unaffected. Presentation only: never changes feed
   * content, layout, or content hierarchy — only CSS custom-property values
   * via the rendered `data-theme` attribute.
   */
  theme?: InfoboardDisplayTheme;
  /**
   * Per-board header configuration (INFOBOARD-V2).
   * Controls subtitle, time, date, weather visibility and subtitle text.
   */
  headerConfig?: {
    readonly subtitleEnabled?: boolean;
    readonly subtitleText?: string | null;
    /** Contextual section heading below the header (venue display light theme). */
    readonly pageHeadingText?: string | null;
    readonly showTime?: boolean;
    readonly showDate?: boolean;
    readonly showWeather?: boolean;
  };
  /** Per-board Training/Match/Tournament presentation settings. */
  presentation?: Screen1PresentationConfig;
  /** Per-board Screen-1 Studio card overrides and soft pagination preferences. */
  studio?: Screen1StudioConfig | null;
  /** @deprecated Compatibility for callers predating generalized presentation. */
  logoPresentation?: Screen1PresentationConfig;
  /** Preview-only controls around production pagination. Omit on kiosk routes. */
  previewPagination?: {
    readonly activePage: number;
    readonly autoRotate: boolean;
    readonly onPageChange: (page: number) => void;
    readonly onPageCountChange: (pageCount: number) => void;
    readonly onPaginationStructureChange?: (
      structure: readonly {
        readonly key: string;
        readonly label: string;
        readonly kind: "training-group" | "event";
        readonly eventType?: string;
      }[][],
    ) => void;
  };
  /** Preview-only: keep the supplied simulated moment fixed. */
  liveClock?: boolean;
};

// ── Constants ─────────────────────────────────────────────────────────────────

// ── Content-demand layout model ───────────────────────────────────────────────
//
// Each card receives flex-grow proportional to its semantic content demand.
// Denser cards (e.g. 6-row training groups) get proportionally more of the
// available viewport height. This replaces the old fragile count-specific
// flex-grow rules (training-count=4/5/6, tournament fixed grow, etc.).
//
// Exported for regression testing.

/** Base demand for any training-group card (regardless of row count). */
export const CARD_DEMAND_TRAINING_BASE = 1.0;
/** Added demand per training row — drives proportional height growth. */
export const CARD_DEMAND_TRAINING_ROW = 0.55;
/**
 * Content-safe baseline demand for a simple Match card.
 * Reflects the full vertical presentation stack (type label, home/away
 * identity with logos, VS., time, Kabine, Platz) — not logo presence alone.
 */
export const CARD_DEMAND_MATCH = 2.2;
/** Added demand per team sub-name line (e.g. "E1") in match identity. */
export const CARD_DEMAND_MATCH_SUB_TEAM = 0.22;
/** Added demand when an end time is shown in the TIME zone. */
export const CARD_DEMAND_MATCH_END_TIME = 0.12;
/** Base demand for a tournament card. */
export const CARD_DEMAND_TOURNAMENT_BASE = 1.5;
/** Legacy demand increment retained for compatibility with exported helpers. */
export const CARD_DEMAND_TOURNAMENT_DISPLAY_ROW = 0.25;
/** Added demand per canonical KABINE allocation row. */
export const CARD_DEMAND_TOURNAMENT_PARTICIPANT = 0.3;
/** @deprecated Use resolveTournamentParticipantGrid() — kept for legacy demand tests. */
export const TOURNAMENT_PARTICIPANT_DISPLAY_COLUMNS = 2;
/**
 * Maximum total demand per rendered page inside the footer-safe content area.
 *
 * The former 12.0 limit modelled the complete viewport even though the kiosk
 * shell permanently consumes height for its header, optional subtitle, main
 * padding/card gaps, and footer. 8.5 is the conservative capacity calibrated
 * for that actual remaining region at the physical-TV target viewport. The
 * semantic demand weights remain unchanged, so approved training-row spacing
 * is preserved; oversized consecutive cohorts move to another page instead.
 */
/** @deprecated Import SCREEN1_PAGE_DEMAND_MAX from screen1-logo-settings. */
export const CARD_DEMAND_PAGE_MAX = SCREEN1_PAGE_DEMAND_MAX;

/**
 * Demand for a training-group card with `rowCount` simultaneous training rows.
 * Exported for regression testing.
 */
export function computeTrainingGroupDemand(rowCount: number): number {
  const rows = Math.max(1, rowCount);
  return CARD_DEMAND_TRAINING_BASE + rows * CARD_DEMAND_TRAINING_ROW;
}

/**
 * Maximum training rows that fit in one footer-safe page at the given demand ceiling.
 * Exported for regression testing.
 */
export function maxTrainingRowsForPageCapacity(maxDemand: number): number {
  const available = maxDemand - CARD_DEMAND_TRAINING_BASE;
  if (available <= 0) return 1;
  return Math.max(1, Math.floor(available / CARD_DEMAND_TRAINING_ROW));
}

/**
 * Splits training cohorts whose semantic demand exceeds `maxDemand` into
 * deterministic continuation chunks. Each chunk keeps the same start time,
 * typography contract, and row order. Normal cohorts that fit remain atomic.
 *
 * Exported for regression testing.
 */
export function expandOversizedTrainingGroups(
  items: readonly DisplayItem[],
  demands: readonly number[],
  maxDemand: number,
): { items: DisplayItem[]; demands: number[] } {
  const expandedItems: DisplayItem[] = [];
  const expandedDemands: number[] = [];
  const maxRows = maxTrainingRowsForPageCapacity(maxDemand);

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const demand = demands[i] ?? 1.0;

    if (item.kind !== "training-group") {
      expandedItems.push(item);
      expandedDemands.push(demand);
      continue;
    }

    const cohortDemand = computeTrainingGroupDemand(item.items.length);
    if (cohortDemand <= maxDemand) {
      expandedItems.push(item);
      expandedDemands.push(cohortDemand);
      continue;
    }

    for (let start = 0; start < item.items.length; start += maxRows) {
      const chunk = item.items.slice(start, start + maxRows);
      expandedItems.push({
        kind: "training-group",
        items: chunk,
        temporal: item.temporal,
        cohortContinuation: start > 0,
      });
      expandedDemands.push(computeTrainingGroupDemand(chunk.length));
    }
  }

  return { items: expandedItems, demands: expandedDemands };
}

/**
 * Per-card density for grouped training rows.
 * Typography and spacing are presentation-controlled; pagination owns density.
 *
 * Exported for regression testing.
 */
export function trainingGroupDensityTier(
  rowCount: number,
): ReturnType<typeof resolveTrainingParticipantDensity> {
  return resolveTrainingParticipantDensity(rowCount);
}

/**
 * Centre participant display rows for tournament identity presentation.
 * Reflects the max-four-per-row participant grid (R7).
 * Exported for regression testing.
 */
export function computeTournamentParticipantDisplayRows(
  participantCount: number,
): number {
  return tournamentParticipantDisplayRows(participantCount);
}

export function computeMatchDemand(event: InfoboardScreen1Event): number {
  let demand = CARD_DEMAND_MATCH;
  if (event.endAt !== null && event.endAt !== event.startAt) {
    demand += CARD_DEMAND_MATCH_END_TIME;
  }
  return demand;
}

/**
 * Content-safe minimum demand for a MATCH card — the floor used before
 * proportional viewport distribution. Equals computeMatchDemand() because
 * the baseline already encodes the full safe presentation stack.
 * Exported for regression testing.
 */
export function computeMatchContentSafeMinimum(
  event: InfoboardScreen1Event,
): number {
  return computeMatchDemand(event);
}

/**
 * Semantic demand for a TOURNAMENT card.
 * Every canonical participant produces one KABINE allocation row, so demand
 * grows linearly for the complete 1–N participant collection.
 * Exported for regression testing.
 */
export function computeTournamentDemand(
  participantAllocations: readonly InfoboardTeamAllocationPresentation[] | undefined,
): number {
  const count = participantAllocations?.length ?? 0;
  if (count === 0) return CARD_DEMAND_TOURNAMENT_BASE;
  return CARD_DEMAND_TOURNAMENT_BASE + count * CARD_DEMAND_TOURNAMENT_PARTICIPANT;
}

/**
 * Demand for a non-training event card (legacy test helper).
 * Prefer computeMatchDemand / computeTournamentDemand for semantic inputs.
 * Exported for regression testing.
 */
export function computeEventDemand(
  type: string,
  participantCount: number = 0,
): number {
  if (type === "TOURNAMENT") {
    if (participantCount === 0) return CARD_DEMAND_TOURNAMENT_BASE;
    return (
      CARD_DEMAND_TOURNAMENT_BASE
      + participantCount * CARD_DEMAND_TOURNAMENT_PARTICIPANT
    );
  }
  return CARD_DEMAND_MATCH;
}

/**
 * Maps total page demand to an adaptive internal-spacing tier.
 * Each tier applies progressively tighter padding/row-height via CSS.
 *
 *   normal — generous spacing for low-density displays.
 *   dense  — modestly tightened for moderate-density displays.
 *   ultra  — significantly tightened when approaching the page limit.
 *
 * Exported for regression testing.
 */
export function densityTier(totalDemand: number): "normal" | "dense" | "ultra" {
  if (totalDemand > 11) return "ultra";
  if (totalDemand > 8) return "dense";
  return "normal";
}

/**
 * Maps total page demand to a layout distribution mode.
 *
 * SPARSE days (1–2 low-demand cards) must not absorb all remaining
 * viewport height. Cards should appear comfortably sized with the
 * unused board background visible below the activity stack.
 *
 * FILL days (multiple or high-demand cards) distribute the full
 * available viewport proportionally via flex-grow so the content
 * cannot be clipped.
 *
 * The threshold (4.0) is placed above the maximum demand any single
 * low-content card can produce (~1.55 for a 1-row training, ~2.2 for
 * a simple match) so solo cards and low-demand sparse pages use bounded mode.
 * A 1-training-group with 6 rows produces demand ≥ 4.3 and therefore
 * correctly uses FILL mode.
 *
 *   sparse — bounded: max-height capped at demand × 25vh per card.
 *            Unused space shows as dark board background below cards.
 *   fill   — proportional: flex-grow distributes full viewport height
 *            (existing behaviour; preserves no-clipping guarantee).
 *
 * Exported for regression testing.
 */
export const LAYOUT_MODE_SPARSE_THRESHOLD = 4.0;

export function layoutModeTier(totalDemand: number): "sparse" | "fill" {
  return totalDemand < LAYOUT_MODE_SPARSE_THRESHOLD ? "sparse" : "fill";
}

// ── Event-type labels (presentation-only, German) ─────────────────────────────

const EVENT_TYPE_LABELS: Record<PublishingEventType, string> = {
  TRAINING: "TRAINING",
  MATCH: "MATCH",
  TOURNAMENT: "TURNIER",
  OTHER: "EVENT",
  VACATION_PERIOD: "FERIENBLOCK",
};

// ── Temporal types ────────────────────────────────────────────────────────────

type TemporalBucket = "current" | "next" | "later";

export type FlatEvent = {
  event: InfoboardScreen1Event;
  temporal: TemporalBucket;
};

/**
 * A displayable unit in the rendered card list.
 *
 *   "event"          — a single non-training event (or single training at a
 *                      unique start time), rendered with the standard EventCard.
 *   "training-group" — two or more TRAINING events sharing the same startAt,
 *                      collapsed into one aggregate TrainingGroupCard.
 *
 * Exported for regression testing of demand computation and pagination.
 */
export type DisplayItem =
  | { kind: "event"; item: FlatEvent }
  | {
      kind: "training-group";
      items: FlatEvent[];
      temporal: TemporalBucket;
      /** True when this card continues an oversized same-start cohort. */
      cohortContinuation?: boolean;
    };

/**
 * Splits a display list into pages whose total content demand does not exceed
 * `maxDemand`. Never splits a card in the middle. Current/next activities
 * appear first (input order preserved).
 *
 * Returns a single-element array on normal days. Returns an empty array when
 * `items` is empty.
 *
 * Exported for regression testing.
 */
export function paginateDisplayList(
  items: readonly DisplayItem[],
  demands: readonly number[],
  maxDemand: number = CARD_DEMAND_PAGE_MAX,
): DisplayItem[][] {
  const { items: expandedItems, demands: expandedDemands } =
    expandOversizedTrainingGroups(items, demands, maxDemand);

  if (expandedItems.length === 0) return [];
  const pages: DisplayItem[][] = [];
  let currentPage: DisplayItem[] = [];
  let currentDemand = 0;
  for (let i = 0; i < expandedItems.length; i++) {
    const d = expandedDemands[i] ?? 1.0;
    const item = expandedItems[i]!;
    if (currentPage.length > 0 && currentDemand + d > maxDemand) {
      pages.push(currentPage);
      currentPage = [item];
      currentDemand = d;
    } else {
      currentPage.push(item);
      currentDemand += d;
    }
  }
  if (currentPage.length > 0) pages.push(currentPage);
  return pages;
}

// ── Time / date formatting ────────────────────────────────────────────────────

function formatTime(isoString: string, timeZone: string): string {
  return new Intl.DateTimeFormat("de-CH", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    hour12: false,
  }).format(new Date(isoString));
}

export type TrainingCohortTimePresentation = {
  readonly startTime: string;
  readonly primaryEndTime: string | null;
  readonly allSameEnd: boolean;
  readonly rowEndAnnotations: readonly (string | null)[];
  readonly hasRowEndAnnotations: boolean;
};

/**
 * Resolves left TIME-card content for a same-start training cohort.
 *
 * Same-end cohorts show start + "bis end" once in the TIME zone.
 * Mixed-end cohorts use the majority end in the TIME card and surface
 * differing row ends as aligned secondary annotations — never in team names.
 *
 * Exported for regression testing.
 */
export function resolveTrainingCohortTimePresentation(
  items: readonly FlatEvent[],
  timeZone: string,
): TrainingCohortTimePresentation {
  const first = items[0];
  const startTime = formatTime(first.event.startAt, timeZone);
  const firstEndAt = first.event.endAt;
  const allSameEnd = items.every((it) => it.event.endAt === firstEndAt);

  const endCounts = new Map<string, number>();
  for (const item of items) {
    const endAt = item.event.endAt;
    if (endAt !== null) {
      endCounts.set(endAt, (endCounts.get(endAt) ?? 0) + 1);
    }
  }

  let primaryEndAt: string | null = null;
  if (allSameEnd) {
    primaryEndAt = firstEndAt;
  } else if (endCounts.size > 0) {
    let maxCount = 0;
    for (const [endAt, count] of endCounts) {
      if (count > maxCount) {
        maxCount = count;
        primaryEndAt = endAt;
      }
    }
  }

  const primaryEndTime =
    primaryEndAt !== null ? formatTime(primaryEndAt, timeZone) : null;

  const rowEndAnnotations = items.map((item) => {
    const rowEndAt = item.event.endAt;
    if (primaryEndAt === null || rowEndAt === null || rowEndAt === primaryEndAt) {
      return null;
    }
    return formatTime(rowEndAt, timeZone);
  });

  return {
    startTime,
    primaryEndTime,
    allSameEnd,
    rowEndAnnotations,
    hasRowEndAnnotations: rowEndAnnotations.some((annotation) => annotation !== null),
  };
}

function formatDisplayDate(dateKey: string): string {
  const d = new Date(dateKey + "T12:00:00.000Z");
  return d.toLocaleDateString("de-CH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// ── Temporal status helpers ───────────────────────────────────────────────────

/**
 * Returns the inline status label for an event card.
 *   current → "JETZT"
 *   next    → "ALS NÄCHSTES"
 *   later   → null (no label)
 *
 * No countdown text is ever returned; only JETZT or ALS NÄCHSTES.
 */
function statusLabel(temporal: TemporalBucket): string | null {
  if (temporal === "current") return "JETZT";
  if (temporal === "next") return "ALS NÄCHSTES";
  return null;
}

type VenueTimeColumnContentProps = {
  temporal: TemporalBucket;
  label: string | null;
  children: ReactNode;
};

/** R11R3 — ALS NÄCHSTES / JETZT in header; start + end time centred in body. */
function VenueTimeColumnContent({
  temporal,
  label,
  children,
}: VenueTimeColumnContentProps): ReactElement {
  return (
    <div
      className={styles.venueColumnComposition}
      {...{ [VENUE_COLUMN_COMPOSITION_ATTR]: VENUE_COLUMN_COMPOSITION_MARKER }}
      {...{ [TIME_COLUMN_COMPOSITION_ATTR]: TIME_COLUMN_COMPOSITION_MARKER }}
    >
      <div
        className={styles.venueColumnHeader}
        {...{ [VENUE_COLUMN_HEADER_ATTR]: VENUE_COLUMN_HEADER_MARKER }}
        {...{ [TIME_COLUMN_HEADER_ATTR]: TIME_COLUMN_HEADER_MARKER }}
      >
        {label !== null && (
          <span
            className={`${styles.statusLabel} ${styles.venueColumnContext}`}
            data-testid={`status-label-${temporal}`}
            data-status={temporal === "current" ? "current" : "next"}
          >
            {label}
          </span>
        )}
      </div>
      <div
        className={styles.venueColumnBody}
        {...{ [VENUE_COLUMN_BODY_ATTR]: VENUE_COLUMN_BODY_MARKER }}
        {...{ [TIME_COLUMN_BODY_ATTR]: TIME_COLUMN_BODY_MARKER }}
      >
        <div className={styles.venueColumnPrimary} data-venue-time-primary="true">
          {children}
        </div>
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function findEventExtension(
  eventId: string,
  extensions: readonly InfoboardEventPresentationExtension[] | undefined,
): InfoboardEventPresentationExtension | null {
  if (extensions === undefined) return null;
  for (const ext of extensions) {
    if (ext.eventId === eventId) return ext;
  }
  return null;
}

function buildFlatList(feed: InfoboardScreen1Feed): FlatEvent[] {
  const result: FlatEvent[] = [];
  for (const event of feed.current) {
    result.push({ event, temporal: "current" });
  }
  for (const event of feed.next) {
    result.push({ event, temporal: "next" });
  }
  for (const event of feed.later) {
    result.push({ event, temporal: "later" });
  }
  return result;
}

/**
 * Groups TRAINING events that share an identical startAt ISO string into a
 * single training-group display item.
 *
 * ALL trainings — including solo ones — use the training-group card so the
 * visual language is consistent regardless of how many teams share a start
 * time. This satisfies the "one training and six simultaneous trainings
 * should feel like the same component" requirement.
 */
export function buildDisplayList(flatList: FlatEvent[]): DisplayItem[] {
  // First pass: bucket ALL training events by startAt
  const trainingByStart = new Map<string, FlatEvent[]>();
  for (const item of flatList) {
    if (item.event.type === "TRAINING") {
      const key = item.event.startAt;
      let bucket = trainingByStart.get(key);
      if (bucket === undefined) {
        bucket = [];
        trainingByStart.set(key, bucket);
      }
      bucket.push(item);
    }
  }

  // Second pass: emit display items preserving original list order
  const emitted = new Set<string>();
  const result: DisplayItem[] = [];

  for (const item of flatList) {
    if (item.event.type === "TRAINING") {
      const key = item.event.startAt;
      if (emitted.has(key)) continue; // already emitted as part of a group
      emitted.add(key);

      const group = trainingByStart.get(key)!;
      // All training groups (including solo) use training-group card.
      result.push({ kind: "training-group", items: group, temporal: item.temporal });
    } else {
      result.push({ kind: "event", item });
    }
  }

  return result;
}

export type MatchTeamNameSize = "normal" | "medium" | "minimum";

/**
 * Deterministic Match-only typography tier.
 *
 * The configured display name remains one label and one line. Short names keep
 * the density architecture's normal size; longer labels receive progressively
 * smaller caps so they can coexist with the reserved Match logo slot without
 * runtime DOM measurement.
 */
export function matchTeamNameSize(label: string): MatchTeamNameSize {
  const normalizedLength = label.trim().replace(/\s+/g, " ").length;
  if (normalizedLength <= 18) return "normal";
  if (normalizedLength <= 25) return "medium";
  return "minimum";
}

/** Event-family accent key for the card left stripe. */
function stripeKey(type: PublishingEventType): string {
  if (type === "MATCH") return "red";
  if (type === "TOURNAMENT") return "orange";
  return "blue";
}

type MatchClubLogoProps = {
  logoUrl: string | null | undefined;
  clubName: string;
  testId?: string;
  presentation?: "match" | "tournament";
  showLogos?: boolean;
};

/**
 * Reserved-size club crest slot for MATCH / TOURNAMENT presentation.
 * When showLogos is false the slot is omitted entirely (space reclaimed).
 * When enabled but no URL: empty placeholder preserves layout stability.
 */
function MatchClubLogo({
  logoUrl,
  clubName,
  testId,
  presentation = "match",
  showLogos = true,
}: MatchClubLogoProps): ReactElement | null {
  if (!showLogos) return null;

  const logoClassName =
    presentation === "tournament"
      ? logoUrl
        ? styles.tournamentClubLogo
        : styles.tournamentClubLogoPlaceholder
      : logoUrl
        ? styles.matchClubLogo
        : styles.matchClubLogoPlaceholder;

  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- tenant-managed crest URLs from SCE configuration.
      <img
        src={logoUrl}
        alt=""
        aria-hidden="true"
        className={logoClassName}
        data-testid={testId}
      />
    );
  }

  return (
    <span
      className={logoClassName}
      aria-hidden="true"
      data-testid={testId ? `${testId}-placeholder` : undefined}
      title={clubName}
    />
  );
}

type MatchSideIdentityProps = {
  side: InfoboardMatchSidePresentation;
  rowTestId: string;
  logoTestId: string;
  showLogos?: boolean;
};

type TrainingIdentityRowProps = {
  lines: { readonly primary: string; readonly secondary: string | null };
  clubLogoSrc: string | null;
  showLogos: boolean;
  eventId: string;
  rowEndAnnotation?: string | null;
};

function TrainingIdentityRow({
  lines,
  clubLogoSrc,
  showLogos,
  eventId,
  rowEndAnnotation = null,
}: TrainingIdentityRowProps): ReactElement {
  return (
    <div
      className={styles.trainingIdentityRow}
      data-testid="training-group-row"
      data-training-identity-row="true"
      data-training-identity-orientation={
        R11_TRAINING_IDENTITY_HORIZONTAL ? "horizontal" : "vertical"
      }
    >
      <div className={styles.matchCrestSlot}>
        {showLogos && clubLogoSrc !== null ? (
          // eslint-disable-next-line @next/next/no-img-element -- tenant-managed crest URL.
          <img
            src={clubLogoSrc}
            alt=""
            aria-hidden="true"
            className={styles.trainingClubLogo}
            data-testid="training-team-logo"
            data-event-id={eventId}
          />
        ) : (
          <span
            className={styles.matchClubLogoPlaceholder}
            aria-hidden="true"
            data-testid="training-team-logo-placeholder"
          />
        )}
      </div>
      <div className={styles.matchSideText}>
        <span
          className={styles.venueTeamDisplayName}
          {...{ [VENUE_TEAM_TYPOGRAPHY_ATTR]: VENUE_TEAM_TYPOGRAPHY_PRIMARY }}
          data-training-identity-primary
        >
          {lines.primary}
        </span>
        {lines.secondary !== null && (
          <span
            className={styles.venueTeamCategoryLabel}
            {...{ [VENUE_TEAM_TYPOGRAPHY_ATTR]: VENUE_TEAM_TYPOGRAPHY_SECONDARY }}
            data-training-identity-secondary
          >
            {lines.secondary}
          </span>
        )}
        {rowEndAnnotation !== null && (
          <span
            className={styles.trainingGroupRowEndTime}
            aria-label="Bis"
            data-testid="training-row-end-annotation"
          >
            bis {rowEndAnnotation}
          </span>
        )}
      </div>
    </div>
  );
}

function MatchSideIdentity({
  side,
  rowTestId,
  logoTestId,
  showLogos = true,
}: MatchSideIdentityProps): ReactElement {
  return (
    <div className={styles.matchSideBlock} data-testid={rowTestId}>
      <div className={styles.matchCrestSlot}>
        <MatchClubLogo
          logoUrl={side.clubLogoUrl}
          clubName={side.clubDisplayName}
          testId={logoTestId}
          showLogos={showLogos}
        />
      </div>
      <div className={styles.matchSideText}>
        <span
          className={styles.venueTeamDisplayName}
          {...{ [VENUE_TEAM_TYPOGRAPHY_ATTR]: VENUE_TEAM_TYPOGRAPHY_PRIMARY }}
          data-match-team-label
        >
          {side.clubDisplayName}
        </span>
        {side.teamSubDisplayName !== null && (
          <span
            className={styles.venueTeamCategoryLabel}
            {...{ [VENUE_TEAM_TYPOGRAPHY_ATTR]: VENUE_TEAM_TYPOGRAPHY_SECONDARY }}
          >
            {side.teamSubDisplayName}
          </span>
        )}
      </div>
    </div>
  );
}

type TournamentParticipantIdentityProps = {
  participant: InfoboardTeamAllocationPresentation;
  showLogos: boolean;
};

function TournamentParticipantIdentity({
  participant,
  showLogos,
}: TournamentParticipantIdentityProps): ReactElement {
  const identity = resolveTournamentParticipantIdentity(participant);
  return (
    <div
      className={styles.tournamentParticipantBlock}
      data-testid={`tournament-participant-${participant.id}`}
    >
      <div className={styles.matchCrestSlot}>
        <MatchClubLogo
          logoUrl={participant.clubLogoUrl ?? null}
          clubName={identity.primary}
          testId={`tournament-participant-logo-${participant.id}`}
          presentation="tournament"
          showLogos={showLogos}
        />
      </div>
      <div className={styles.tournamentParticipantText}>
        <span
          className={`${styles.venueTeamDisplayName} ${styles.tournamentParticipantName}`}
          {...{ [VENUE_TEAM_TYPOGRAPHY_ATTR]: VENUE_TEAM_TYPOGRAPHY_PRIMARY }}
          data-tournament-participant-primary
        >
          {identity.primary}
        </span>
        {identity.secondary !== null && (
          <span
            className={styles.venueTeamCategoryLabel}
            {...{ [VENUE_TEAM_TYPOGRAPHY_ATTR]: VENUE_TEAM_TYPOGRAPHY_SECONDARY }}
            data-tournament-participant-secondary
          >
            {identity.secondary}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Tournament allocation block ───────────────────────────────────────────────

type ParticipantAllocationBlockProps = {
  allocations: readonly InfoboardTeamAllocationPresentation[];
  className?: string;
};

/**
 * Compact allocation matrix for tournaments with canonical participants.
 * Each team is paired explicitly with its dressing room on the same row.
 */
function ParticipantAllocationBlock({
  allocations,
  className,
}: ParticipantAllocationBlockProps): ReactElement {
  return (
    <div
      className={
        className
          ? `${styles.participantAllocationBlock} ${className}`
          : styles.participantAllocationBlock
      }
      data-testid="participant-allocation-block"
    >
      {allocations.map((alloc) => {
        return (
          <div
            key={alloc.id}
            className={
              alloc.isHomeTeam === true
                ? `${styles.participantAllocationRow} ${styles.homeTeamEmphasis}`
                : styles.participantAllocationRow
            }
          >
            {alloc.dressingRoomLabel !== null ? (
              <DressingRoomBadges
                label={alloc.dressingRoomLabel}
                badgeClassName={styles.participantRoomValue}
                groupClassName={styles.dressingRoomBadgeGroup}
              />
            ) : (
              <span className={styles.participantRoomValue}>—</span>
            )}
            <span className={styles.participantTeamName}>
              {(() => {
                const identity = resolveTournamentParticipantIdentity(alloc);
                if (identity.secondary !== null) {
                  return (
                    <>
                      <span data-kabine-team-primary>{identity.primary}</span>
                      <span
                        className={styles.venueTeamCategoryLabel}
                        data-kabine-team-secondary
                      >
                        {identity.secondary}
                      </span>
                    </>
                  );
                }
                return identity.primary;
              })()}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ── Match destination block (RIGHT zone) ─────────────────────────────────────

type MatchDestinationProps = {
  event: InfoboardScreen1Event;
};

function MatchDestination({ event }: MatchDestinationProps): ReactElement {
  const {
    homeDressingRoomLabel,
    awayDressingRoomLabel,
    pitchLabel,
  } = event.allocation;

  const hasHome = homeDressingRoomLabel !== null;
  const hasAway = awayDressingRoomLabel !== null;

  return (
    <>
      <VenueActivityKabine
        className={`${styles.cardDressingRoomZone} ${styles.venueColumnShell}`}
        testId="match-allocation"
      >
        <div
          className={styles.venueColumnComposition}
          {...{ [VENUE_COLUMN_COMPOSITION_ATTR]: VENUE_COLUMN_COMPOSITION_MARKER }}
        >
          <div
            className={styles.venueColumnHeader}
            {...{ [VENUE_COLUMN_HEADER_ATTR]: VENUE_COLUMN_HEADER_MARKER }}
          >
            <VenueSemanticLabel
              kind="KABINE"
              className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
            />
          </div>

          <div
            className={styles.venueColumnBody}
            {...{ [VENUE_COLUMN_BODY_ATTR]: VENUE_COLUMN_BODY_MARKER }}
          >
            {hasHome || hasAway ? (
              <div className={`${styles.matchAllocation} ${styles.venueColumnPrimary}`}>
                {hasHome && (
                  <div className={styles.matchAllocRow}>
                    <DressingRoomBadges
                      label={homeDressingRoomLabel}
                      badgeClassName={styles.matchAllocRoom}
                      groupClassName={styles.dressingRoomBadgeGroup}
                    />
                    <span className={styles.matchAllocRole}>Heim</span>
                  </div>
                )}

                {hasAway && (
                  <div className={styles.matchAllocRow}>
                    <DressingRoomBadges
                      label={awayDressingRoomLabel}
                      badgeClassName={styles.matchAllocRoom}
                      groupClassName={styles.dressingRoomBadgeGroup}
                    />
                    <span className={styles.matchAllocRole}>Gast</span>
                  </div>
                )}
              </div>
            ) : (
              <span
                className={styles.dressingRoomMissing}
                data-testid="dressing-room-unassigned-warning"
              >
                NOCH NICHT ZUGETEILT
              </span>
            )}
          </div>
        </div>
      </VenueActivityKabine>

      <VenueActivityPlatz
        className={`${styles.cardPitchZone} ${styles.venueColumnShell}`}
      >
        <div
          className={styles.venueColumnComposition}
          {...{ [VENUE_COLUMN_COMPOSITION_ATTR]: VENUE_COLUMN_COMPOSITION_MARKER }}
        >
          <div
            className={styles.venueColumnHeader}
            {...{ [VENUE_COLUMN_HEADER_ATTR]: VENUE_COLUMN_HEADER_MARKER }}
          >
            <VenueSemanticLabel
              kind="PLATZ"
              className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
            />
          </div>

          <div
            className={styles.venueColumnBody}
            {...{ [VENUE_COLUMN_BODY_ATTR]: VENUE_COLUMN_BODY_MARKER }}
          >
            {pitchLabel !== null ? (
              <span
                className={`${styles.destPitchValue} ${styles.venueColumnPrimary}`}
                data-testid="pitch-value"
              >
                {pitchLabel}
              </span>
            ) : (
              <span
                className={`${styles.pitchMissing} ${styles.venueColumnPrimary}`}
                data-testid="pitch-unassigned-warning"
              >
                NOCH NICHT ZUGETEILT
              </span>
            )}
          </div>
        </div>
      </VenueActivityPlatz>
    </>
  );
}
// ── Training destination block (RIGHT zone) ──────────────────────────────────

type TrainingDestinationProps = {
  event: InfoboardScreen1Event;
};

function TrainingDestination({ event }: TrainingDestinationProps): ReactElement {
  const {
    homeDressingRoomLabel,
    pitchLabel,
  } = event.allocation;

  return (
    <>
      <VenueActivityKabine
        className={`${styles.cardDressingRoomZone} ${styles.venueColumnShell}`}
        testId="training-allocation"
      >
        <div
          className={styles.venueColumnComposition}
          {...{ [VENUE_COLUMN_COMPOSITION_ATTR]: VENUE_COLUMN_COMPOSITION_MARKER }}
        >
          <div
            className={styles.venueColumnHeader}
            {...{ [VENUE_COLUMN_HEADER_ATTR]: VENUE_COLUMN_HEADER_MARKER }}
          >
            <VenueSemanticLabel
              kind="KABINE"
              className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
            />
          </div>

          <div
            className={styles.venueColumnBody}
            {...{ [VENUE_COLUMN_BODY_ATTR]: VENUE_COLUMN_BODY_MARKER }}
          >
            {homeDressingRoomLabel !== null ? (
              <DressingRoomBadges
                label={homeDressingRoomLabel}
                badgeClassName={`${styles.destRoomValue} ${styles.venueColumnPrimary}`}
                groupClassName={`${styles.dressingRoomBadgeGroup} ${styles.venueColumnPrimary}`}
              />
            ) : (
              <span
                className={styles.dressingRoomMissing}
                data-testid="dressing-room-unassigned-warning"
              >
                NOCH NICHT ZUGETEILT
              </span>
            )}
          </div>
        </div>
      </VenueActivityKabine>

      <VenueActivityPlatz
        className={`${styles.cardPitchZone} ${styles.venueColumnShell}`}
      >
        <div
          className={styles.venueColumnComposition}
          {...{ [VENUE_COLUMN_COMPOSITION_ATTR]: VENUE_COLUMN_COMPOSITION_MARKER }}
        >
          <div
            className={styles.venueColumnHeader}
            {...{ [VENUE_COLUMN_HEADER_ATTR]: VENUE_COLUMN_HEADER_MARKER }}
          >
            <VenueSemanticLabel
              kind="PLATZ"
              className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
            />
          </div>

          <div
            className={styles.venueColumnBody}
            {...{ [VENUE_COLUMN_BODY_ATTR]: VENUE_COLUMN_BODY_MARKER }}
          >
            {pitchLabel !== null ? (
              <span
                className={`${styles.destPitchValue} ${styles.venueColumnPrimary}`}
                data-testid="pitch-value"
              >
                {pitchLabel}
              </span>
            ) : (
              <span
                className={`${styles.pitchMissing} ${styles.venueColumnPrimary}`}
                data-testid="pitch-unassigned-warning"
              >
                NOCH NICHT ZUGETEILT
              </span>
            )}
          </div>
        </div>
      </VenueActivityPlatz>
    </>
  );
}
// ── Tournament destination block (RIGHT zone) ────────────────────────────────

type TournamentDestinationProps = {
  event: InfoboardScreen1Event;
  participantAllocations: readonly InfoboardTeamAllocationPresentation[] | undefined;
};

function TournamentDestination({
  event,
  participantAllocations,
}: TournamentDestinationProps): ReactElement {
  const { pitchLabel } = event.allocation;

  return (
    <>
      <VenueActivityKabine
        className={`${styles.cardDressingRoomZone} ${styles.venueColumnShell}`}
      >
        <div
          className={styles.venueColumnComposition}
          {...{ [VENUE_COLUMN_COMPOSITION_ATTR]: VENUE_COLUMN_COMPOSITION_MARKER }}
        >
          <div
            className={styles.venueColumnHeader}
            {...{ [VENUE_COLUMN_HEADER_ATTR]: VENUE_COLUMN_HEADER_MARKER }}
          >
            <VenueSemanticLabel
              kind="KABINE"
              className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
            />
          </div>

          <div
            className={styles.venueColumnBody}
            {...{ [VENUE_COLUMN_BODY_ATTR]: VENUE_COLUMN_BODY_MARKER }}
          >
            {participantAllocations !== undefined &&
            participantAllocations.length > 0 ? (
              <ParticipantAllocationBlock
                allocations={participantAllocations}
                className={styles.venueColumnPrimary}
              />
            ) : (
              <span
                className={styles.dressingRoomMissing}
                data-testid="dressing-room-unassigned-warning"
              >
                NOCH NICHT ZUGETEILT
              </span>
            )}
          </div>
        </div>
      </VenueActivityKabine>

      <VenueActivityPlatz
        className={`${styles.cardPitchZone} ${styles.venueColumnShell}`}
      >
        <div
          className={styles.venueColumnComposition}
          {...{ [VENUE_COLUMN_COMPOSITION_ATTR]: VENUE_COLUMN_COMPOSITION_MARKER }}
        >
          <div
            className={styles.venueColumnHeader}
            {...{ [VENUE_COLUMN_HEADER_ATTR]: VENUE_COLUMN_HEADER_MARKER }}
          >
            <VenueSemanticLabel
              kind="PLATZ"
              className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
            />
          </div>

          <div
            className={styles.venueColumnBody}
            {...{ [VENUE_COLUMN_BODY_ATTR]: VENUE_COLUMN_BODY_MARKER }}
          >
            {pitchLabel !== null ? (
              <span
                className={`${styles.destPitchValue} ${styles.venueColumnPrimary}`}
                data-testid="pitch-value"
              >
                {pitchLabel}
              </span>
            ) : (
              <span
                className={`${styles.pitchMissing} ${styles.venueColumnPrimary}`}
                data-testid="pitch-unassigned-warning"
              >
                NOCH NICHT ZUGETEILT
              </span>
            )}
          </div>
        </div>
      </VenueActivityPlatz>
    </>
  );
}
// ── Training group card ───────────────────────────────────────────────────────

type TrainingGroupCardProps = {
  items: FlatEvent[];
  timeZone: string;
  theme: InfoboardDisplayTheme;
  /** Content-demand value driving flex-grow on this card. */
  demand: number;
  /** Club name for prefix stripping from team display names. */
  clubName: string;
  /** Existing tenant club logo used for Training team identity. */
  clubLogoSrc: string | null;
  showLogos: boolean;
  cohortContinuation?: boolean;
  /** Resolved per-card typography and logo sizes. */
  cardPresentation: ResolvedTrainingCardPresentation;
  venuePresentationDensity: VenuePresentationDensity;
};

/**
 * Aggregated card for two or more TRAINING events sharing the same start time.
 *
 * Layout:
 *   LEFT ZONE  — JETZT / ALS NÄCHSTES status label + start time + shared end
 *                time (shown once when all trainings end at the same time).
 *   BODY ZONE  — spans the event + destination columns; renders a column-header
 *                row followed by one compact row per team (TEAM | PLATZ | KABINE).
 *
 * Invariants (matching EventCard):
 *   - data-testid="event-row" is preserved so row counts remain testable.
 *   - Missing pitch/dressing-room → NICHT ZUGETEILT warning (amber).
 *   - No referee data rendered.
 *   - No club shirt colours from the mockup — no canonical data source.
 */
function TrainingGroupCard({
  items,
  timeZone,
  theme,
  demand,
  clubName,
  clubLogoSrc,
  showLogos,
  cohortContinuation = false,
  cardPresentation,
  venuePresentationDensity,
}: TrainingGroupCardProps): ReactElement {
  const first = items[0];
  const temporal = first.temporal;
  const startAt = first.event.startAt;
  const label = statusLabel(temporal);
  const stripe = stripeKey("TRAINING");
  const groupDensity = trainingGroupDensityTier(items.length);
  const timePresentation = resolveTrainingCohortTimePresentation(items, timeZone);
  const participantDensity = resolveTrainingParticipantDensity(items.length);
  const trainingAmbientSrc = resolveActivityAmbientSrc("TRAINING", theme);
  const canonicalCrestClamp = scaleVenuePresentationClamp(
    TRAINING_CANONICAL_IDENTITY_CREST_CLAMP,
    venuePresentationDensity,
  );
  const canonicalTeamNameClamp = scaleVenuePresentationClamp(
    TRAINING_CANONICAL_TEAM_NAME_CLAMP,
    venuePresentationDensity,
  );

  return (
    <li
      className={styles.eventCard}
      data-testid="event-row"
      data-venue-activity-grid="true"
      data-type="TRAINING"
      data-temporal={temporal}
      data-stripe={stripe}
      data-training-count={items.length}
      {...{ [TRAINING_ROW_COUNT_ATTR]: items.length }}
      data-group-density={groupDensity}
      data-cohort-continuation={cohortContinuation ? "true" : "false"}
      data-card-demand={demand.toFixed(2)}
      data-venue-operational-ambient={trainingAmbientSrc != null ? "true" : undefined}
      {...{ [TRAINING_PARTICIPANT_DENSITY_ATTR]: participantDensity }}
      style={
        {
          "--ib-card-demand": demand,
          "--ib-training-font-size": scaleVenuePresentationClamp(
            TRAINING_FONT_SIZE_CSS[cardPresentation.teamFontSize].normal,
            venuePresentationDensity,
          ),
          "--ib-training-kabine-font-size": scaleVenuePresentationClamp(
            TRAINING_KABINE_FONT_SIZE_CSS[cardPresentation.kabineFontSize],
            venuePresentationDensity,
          ),
          "--ib-training-platz-font-size": scaleVenuePresentationClamp(
            TRAINING_PLATZ_FONT_SIZE_CSS[cardPresentation.platzFontSize],
            venuePresentationDensity,
          ),
          [TRAINING_ROW_COUNT_VAR]: items.length,
          "--ib-training-logo-size": canonicalCrestClamp,
          [TRAINING_IDENTITY_CREST_SIZE_VAR]: canonicalCrestClamp,
          "--ib-training-club-font-size": scaleVenuePresentationClamp(
            TRAINING_PARTICIPANT_CLUB_CLAMP[participantDensity],
            venuePresentationDensity,
          ),
          "--ib-training-team-font-size": canonicalTeamNameClamp,
          [TRAINING_TEAM_NAME_SIZE_VAR]: canonicalTeamNameClamp,
          "--ib-training-participant-row-gap":
            TRAINING_PARTICIPANT_ROW_GAP[participantDensity],
          "--ib-training-group-pitch-font-size": scaleVenuePresentationClamp(
            TRAINING_PARTICIPANT_PITCH_CLAMP[participantDensity],
            venuePresentationDensity,
          ),
        } as CSSProperties
      }
    >
      <VenueActivityTime
        className={`${styles.cardTimeZone} ${styles.venueColumnShell}`}
        testId="training-group-time-zone"
      >
        <VenueTimeColumnContent temporal={temporal} label={label}>
          <time
            className={styles.eventTime}
            dateTime={startAt}
            data-testid="training-cohort-start-time"
          >
            {timePresentation.startTime}
          </time>

          {timePresentation.primaryEndTime !== null && (
            <span
              className={styles.eventEndTime}
              aria-label="Bis"
              data-testid="training-cohort-end-time"
            >
              bis {timePresentation.primaryEndTime}
            </span>
          )}
        </VenueTimeColumnContent>
      </VenueActivityTime>

      {trainingAmbientSrc != null ? (
        <div
          className={styles.operationalAmbientAnchor}
          data-venue-operational-ambient-anchor="true"
          data-venue-operational-surface={
            theme === "DARK" ? "unified-dark" : undefined
          }
          aria-hidden="true"
        >
          <VenueActivityAmbientLayer
            src={trainingAmbientSrc}
            kind="TRAINING"
            placement="training-matrix-activity"
            testId="venue-training-matrix-ambient"
          />
        </div>
      ) : null}
      <div className={styles.trainingMatrix} data-testid="training-group">
        <div
          className={styles.trainingMatrixHeaders}
          data-testid="training-matrix-headers"
        >
          <div
            className={styles.trainingActivityHeader}
            {...{
              [VENUE_ACTIVITY_ZONE_ATTR]: VENUE_ACTIVITY_ZONE_CONTEXT,
              [VENUE_ACTIVITY_COLUMN_ATTR]: VENUE_ACTIVITY_COLUMN_MARKERS.identity,
            }}
          >
            <VenueSemanticLabel
              kind="TRAINING"
              legacyEventTypeAttr="TRAINING"
              className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
            >
              <ActivityIcon kind="TRAINING" />TRAINING
            </VenueSemanticLabel>
          </div>
          <span {...{ [VENUE_ACTIVITY_COLUMN_ATTR]: VENUE_ACTIVITY_COLUMN_MARKERS.kabine }}>
            <VenueSemanticLabel
              kind="KABINE"
              className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
            />
          </span>
          <span {...{ [VENUE_ACTIVITY_COLUMN_ATTR]: VENUE_ACTIVITY_COLUMN_MARKERS.platz }}>
            <VenueSemanticLabel
              kind="PLATZ"
              className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
            />
          </span>
        </div>

        <div
          className={styles.trainingRowMatrix}
          data-testid="training-row-matrix"
          data-training-row-matrix="true"
        >
          {items.map((it, index) => {
            const rowEndAnnotation = timePresentation.rowEndAnnotations[index];
            const { homeDressingRoomLabel, pitchLabel } = it.event.allocation;
            const lines = resolveTrainingIdentityLines(
              it.event.teamDisplayName ?? it.event.displayTitle,
              clubName,
            );

            return (
              <div
                key={it.event.id}
                className={styles.trainingMatrixRow}
                data-testid="training-matrix-row"
                data-training-row-index={index}
              >
                <div className={styles.trainingMatrixCell}>
                  <TrainingIdentityRow
                    lines={lines}
                    clubLogoSrc={clubLogoSrc}
                    showLogos={showLogos}
                    eventId={it.event.id}
                    rowEndAnnotation={rowEndAnnotation}
                  />
                </div>

                <div className={styles.trainingMatrixCell}>
                  {homeDressingRoomLabel !== null ? (
                    <DressingRoomBadges
                      label={homeDressingRoomLabel}
                      badgeClassName={styles.trainingGroupRoomValue}
                      groupClassName={styles.dressingRoomBadgeGroup}
                    />
                  ) : (
                    <span
                      className={styles.dressingRoomMissing}
                      data-testid="dressing-room-unassigned-warning"
                    >
                      NICHT ZUGETEILT
                    </span>
                  )}
                </div>

                <div className={styles.trainingMatrixCell}>
                  {pitchLabel !== null ? (
                    <span
                      className={styles.trainingGroupPitchValue}
                      data-testid="pitch-value"
                    >
                      {pitchLabel}
                    </span>
                  ) : (
                    <span
                      className={styles.pitchMissing}
                      data-testid="pitch-unassigned-warning"
                    >
                      NICHT ZUGETEILT
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </li>
  );
}
// ── Event card ────────────────────────────────────────────────────────────────

function resolveEventCardStyle(
  resolved: ResolvedCardPresentation,
  venuePresentationDensity: VenuePresentationDensity,
): CSSProperties {
  const scale = (value: string) =>
    scaleVenuePresentationClamp(value, venuePresentationDensity);
  if (resolved.kind === "match" || resolved.kind === "other") {
    const p = resolved.presentation;
    return {
      "--ib-match-font-size": scale(MATCH_FONT_SIZE_CSS[p.teamFontSize].primary),
      "--ib-match-opponent-font-size": scale(
        MATCH_FONT_SIZE_CSS[p.teamFontSize].opponent,
      ),
      "--ib-match-secondary-font-size": scale(
        MATCH_FONT_SIZE_CSS[p.teamFontSize].opponent,
      ),
      "--ib-match-kabine-font-size": scale(
        MATCH_KABINE_FONT_SIZE_CSS[p.kabineFontSize],
      ),
      "--ib-match-platz-font-size": scale(
        MATCH_PLATZ_FONT_SIZE_CSS[p.platzFontSize],
      ),
      "--ib-match-logo-size": scaleVenueDistanceMatchLogoSize(
        MATCH_LOGO_SIZE_CSS[p.logoSize],
        venuePresentationDensity,
      ),
    } as CSSProperties;
  }
  if (resolved.kind === "tournament") {
    const p = resolved.presentation;
    return {
      "--ib-tournament-font-size": scale(TOURNAMENT_FONT_SIZE_CSS[p.teamFontSize]),
      "--ib-tournament-kabine-font-size": scale(
        TOURNAMENT_KABINE_FONT_SIZE_CSS[p.kabineFontSize],
      ),
      "--ib-tournament-platz-font-size": scale(
        TOURNAMENT_PLATZ_FONT_SIZE_CSS[p.platzFontSize],
      ),
      "--ib-tournament-logo-size": scale(TOURNAMENT_LOGO_SIZE_CSS[p.logoSize]),
    } as CSSProperties;
  }
  if (resolved.kind === "training") {
    const p = resolved.presentation;
    return {
      "--ib-training-font-size": scale(TRAINING_FONT_SIZE_CSS[p.teamFontSize].normal),
      "--ib-training-kabine-font-size": scale(
        TRAINING_KABINE_FONT_SIZE_CSS[p.kabineFontSize],
      ),
      "--ib-training-platz-font-size": scale(
        TRAINING_PLATZ_FONT_SIZE_CSS[p.platzFontSize],
      ),
      "--ib-training-logo-size": scale(TRAINING_LOGO_SIZE_CSS[p.logoSize]),
    } as CSSProperties;
  }
  return {} as CSSProperties;
}

type EventCardProps = {
  item: FlatEvent;
  timeZone: string;
  theme: InfoboardDisplayTheme;
  participantAllocations: readonly InfoboardTeamAllocationPresentation[] | undefined;
  /** Content-demand value driving flex-grow on this card. */
  demand: number;
  presentation?: Screen1PresentationConfig;
  cardStyle?: CSSProperties;
  resolvedPresentation?: ResolvedCardPresentation;
  tenantLogoUrl?: string | null;
  tenantClubName?: string | null;
  venuePresentationDensity?: VenuePresentationDensity;
};

function EventCard({
  item,
  timeZone,
  theme,
  participantAllocations,
  demand,
  presentation = DEFAULT_SCREEN1_PRESENTATION,
  cardStyle,
  resolvedPresentation,
  tenantLogoUrl = null,
  tenantClubName = null,
  venuePresentationDensity = "standard",
}: EventCardProps): ReactElement {
  const { event, temporal } = item;
  const startTime = formatTime(event.startAt, timeZone);
  const rawEndTime = event.endAt !== null ? formatTime(event.endAt, timeZone) : null;
  // Do not show a fake/meaningless duration: suppress endTime when it equals
  // startTime (e.g. endAt was set to startAt in the source) or when no explicit
  // end is recorded. Training sessions with genuine endAt pass this guard.
  const endTime = rawEndTime !== null && rawEndTime !== startTime ? rawEndTime : null;
  const isMatch = event.type === "MATCH";
  const isTournament = event.type === "TOURNAMENT";
  const activityAmbientSrc = resolveActivityAmbientSrc(event.type, theme);
  const activityAmbientKind = isInfoboardActivityAmbientKind(event.type)
    ? event.type
    : null;
  const matchShowLogos =
    resolvedPresentation?.kind === "match" || resolvedPresentation?.kind === "other"
      ? resolvedPresentation.presentation.showLogos
      : presentation.matchShowLogos;
  const tournamentShowLogos =
    resolvedPresentation?.kind === "tournament"
      ? resolvedPresentation.presentation.showLogos
      : presentation.tournamentShowLogos;

  const label = statusLabel(temporal);
  const stripe = stripeKey(event.type);

  const semanticActivityLabel = EVENT_TYPE_LABELS[event.type] ?? event.type;
  // Canonical feed field: event.matchPresentation; resolver mirrors mapper when absent.
  const matchPresentation = isMatch
    ? resolveScreen1EventMatchPresentation(event, tenantLogoUrl, tenantClubName)
    : null;

  const operationalAmbient =
    activityAmbientSrc != null && activityAmbientKind != null ? (
      <div
        className={styles.operationalAmbientAnchor}
        data-venue-operational-ambient-anchor="true"
        data-venue-operational-surface={
          theme === "DARK" ? "unified-dark" : undefined
        }
        aria-hidden="true"
      >
        <VenueActivityAmbientLayer src={activityAmbientSrc} kind={activityAmbientKind} />
      </div>
    ) : undefined;

  return (
    <VenueActivityCard
      className={styles.eventCard}
      data-type={event.type}
      data-temporal={temporal}
      data-stripe={stripe}
      data-card-demand={demand.toFixed(2)}
      style={{ "--ib-card-demand": demand, ...cardStyle } as CSSProperties}
      operationalAmbient={operationalAmbient}
      time={
        <VenueActivityTime
          className={`${styles.cardTimeZone} ${styles.venueColumnShell}`}
        >
          <VenueTimeColumnContent temporal={temporal} label={label}>
            <time className={styles.eventTime} dateTime={event.startAt}>
              {startTime}
            </time>
            {endTime !== null && (
              <span className={styles.eventEndTime} aria-label="Bis">
                bis {endTime}
              </span>
            )}
          </VenueTimeColumnContent>
        </VenueActivityTime>
      }
      identity={
        <VenueActivityIdentity
          className={`${styles.cardEventZone} ${styles.venueColumnShell}`}
        >
          <div
          className={styles.venueColumnComposition}
          {...{ [VENUE_COLUMN_COMPOSITION_ATTR]: VENUE_COLUMN_COMPOSITION_MARKER }}
        >
            <div
              className={styles.venueColumnHeader}
              {...{ [VENUE_COLUMN_HEADER_ATTR]: VENUE_COLUMN_HEADER_MARKER }}
            >
              <div
                className={styles.activityContextZone}
                {...{ [VENUE_ACTIVITY_ZONE_ATTR]: VENUE_ACTIVITY_ZONE_CONTEXT }}
                data-testid="venue-activity-context"
              >
                {(() => {
                  const labelKind = venueSemanticLabelKindForEventType(event.type);
                  if (labelKind !== null) {
                    return (
                      <VenueSemanticLabel
                        kind={labelKind}
                        legacyEventTypeAttr={event.type}
                        className={`${styles.eventTypeLabel} ${styles.venueSemanticLabel}`}
                      >
                        {(event.type === "TRAINING" || event.type === "MATCH" || event.type === "TOURNAMENT") && (
                          <ActivityIcon kind={event.type} />
                        )}
                        {semanticActivityLabel}
                      </VenueSemanticLabel>
                    );
                  }
                  return (
                    <span className={styles.eventTypeLabel} data-event-type={event.type}>
                      {semanticActivityLabel}
                    </span>
                  );
                })()}

                {isTournament && (
                  <span
                    className={`${styles.tournamentTitle} ${styles.venueTeamDisplayName}`}
                  >
                    {event.displayTitle}
                  </span>
                )}
              </div>
            </div>

            <div
              className={styles.venueColumnBody}
              {...{ [VENUE_COLUMN_BODY_ATTR]: VENUE_COLUMN_BODY_MARKER }}
            >
              <div
                className={styles.activityPrimaryZone}
                {...{ [VENUE_ACTIVITY_ZONE_ATTR]: VENUE_ACTIVITY_ZONE_PRIMARY }}
                data-testid="venue-activity-primary"
              >
            {isMatch && matchPresentation ? (
              <div
                className={styles.matchIdentity}
                {...{ [VENUE_MATCH_LAYOUT_ATTR]: VENUE_MATCH_LAYOUT_SYMMETRIC }}
                data-testid="venue-match-identity"
              >
                <MatchSideIdentity
                  side={matchPresentation.home}
                  rowTestId="match-home-team-row"
                  logoTestId="home-team-logo"
                  showLogos={matchShowLogos}
                />
                <span
                  className={`${styles.vsLabel} ${styles.matchVersusLabel}`}
                  aria-hidden="true"
                  data-testid="venue-match-vs"
                  {...{ [VENUE_MATCH_VERSUS_ATTR]: "true" }}
                >
                  VS.
                </span>
                {matchPresentation.away !== null && (
                  <MatchSideIdentity
                    side={matchPresentation.away}
                    rowTestId="match-away-team-row"
                    logoTestId="away-team-logo"
                    showLogos={matchShowLogos}
                  />
                )}
              </div>
            ) : isTournament ? (
              participantAllocations !== undefined &&
              participantAllocations.length > 0 ? (
                <div
                  className={styles.tournamentParticipantBlocks}
                  data-testid="tournament-participants"
                  data-tournament-participant-count={participantAllocations.length}
                  data-tournament-participant-max-columns={
                    TOURNAMENT_MAX_PARTICIPANTS_PER_ROW
                  }
                  data-tournament-participant-row-pattern={tournamentParticipantRowPattern(
                    participantAllocations.length,
                  ).join("+")}
                  {...{
                    [TOURNAMENT_PARTICIPANT_DENSITY_ATTR]:
                      resolveTournamentParticipantDensity(
                        participantAllocations.length,
                      ),
                  }}
                  style={
                    {
                      [TOURNAMENT_PARTICIPANT_COLUMNS_VAR]:
                        resolveTournamentParticipantGrid(
                          participantAllocations.length,
                        ).columns,
                      "--ib-tournament-participant-logo-size":
                        scaleVenuePresentationClamp(
                          TOURNAMENT_PARTICIPANT_LOGO_CLAMP[
                            resolveTournamentParticipantDensity(
                              participantAllocations.length,
                            )
                          ],
                          venuePresentationDensity,
                        ),
                      "--ib-tournament-participant-name-size":
                        scaleVenuePresentationClamp(
                          TOURNAMENT_PARTICIPANT_NAME_CLAMP[
                            resolveTournamentParticipantDensity(
                              participantAllocations.length,
                            )
                          ],
                          venuePresentationDensity,
                        ),
                    } as CSSProperties
                  }
                >
                  {participantAllocations.map((participant) => (
                    <TournamentParticipantIdentity
                      key={participant.id}
                      participant={participant}
                      showLogos={tournamentShowLogos}
                    />
                  ))}
                </div>
              ) : (
                <div className={styles.tournamentIdentity} />
              )
            ) : (
              <div className={styles.trainingIdentity}>
                {(() => {
                  const trainingLabel =
                    event.teamDisplayName ?? event.displayTitle;
                  const lines = resolveTrainingIdentityLines(
                    trainingLabel,
                    tenantClubName,
                  );
                  if (!lines.primary) return null;
                  return (
                    <TrainingIdentityRow
                      lines={lines}
                      clubLogoSrc={tenantLogoUrl}
                      showLogos={
                        resolvedPresentation?.kind === "training"
                          ? resolvedPresentation.presentation.showLogos
                          : presentation.trainingShowLogos
                      }
                      eventId={event.id}
                    />
                  );
                })()}
                {event.organizerDisplayName !== null && (
                  <span className={styles.eventTeamSubtitle}>
                    {event.organizerDisplayName}
                  </span>
                )}
              </div>
            )}
              </div>
            </div>
          </div>
        </VenueActivityIdentity>
      }
      kabine={
        isMatch ? (
          <MatchDestination event={event} />
        ) : isTournament ? (
          <TournamentDestination
            event={event}
            participantAllocations={participantAllocations}
          />
        ) : (
          <TrainingDestination event={event} />
        )
      }
      platz={undefined}
    />
  );
}

// ── Root component ────────────────────────────────────────────────────────────

export function InfoboardScreen1({
  emptyPreview,
  feed,
  branding,
  announcement,
  eventPresentation,
  currentTimeIso,
  weather,
  theme = DEFAULT_INFOBOARD_DISPLAY_THEME,
  headerConfig,
  presentation: presentationProp,
  logoPresentation: legacyLogoPresentation,
  studio: studioProp,
  previewPagination,
  liveClock = true,
}: InfoboardScreen1Props): ReactElement {
  const presentation =
    presentationProp ?? legacyLogoPresentation ?? DEFAULT_SCREEN1_PRESENTATION;
  const studio = studioProp ?? EMPTY_SCREEN1_STUDIO_CONFIG;
  const { tenant } = feed;
  const timeZone = tenant.timezone;
  const design=readDesign(studio.design) ?? defaultDesign;
  const themeAttr = theme.toLowerCase();

  const clockSeed = currentTimeIso ?? feed.generatedAt;
  const liveTimeIso = useKioskClock(clockSeed, liveClock);
  const visibleFeed = useMemo(() => {
    if (currentTimeIso == null) return feed;
    return filterExpiredScreen1Feed(feed, new Date(liveTimeIso));
  }, [feed, liveTimeIso, currentTimeIso]);

  // Header visibility settings (per-board config or defaults)
  const showTime = headerConfig?.showTime !== false;
  const showDate = headerConfig?.showDate !== false;
  const showWeather = studio.showWeather ?? (headerConfig?.showWeather === true);
  const subtitleEnabled = headerConfig?.subtitleEnabled !== false;
  const subtitleText = headerConfig?.subtitleText?.trim() ?? null;
  const pageHeadingText = headerConfig?.pageHeadingText?.trim() ?? null;
  const { shellTheme, venueDisplayLight, subtitlePlacement } =
    resolveKioskShellThemePresentation(theme);
  const headerWelcomeSubtitle =
    subtitleEnabled && subtitleText != null
      ? resolveKioskHeaderWelcomeSubtitle(subtitleText, theme)
      : null;

  // Club name for prefix stripping (presentation-only)
  const clubNameUpper = tenant.name.toUpperCase();

  const flatList = buildFlatList(visibleFeed);
  const rawDisplayList = buildDisplayList(flatList);

  // Pre-compute demands with per-card presentation scaling.
  const rawItemDemands: number[] = rawDisplayList.map((item) => {
    const scale = resolveCardDemandScale(item, presentation, studio);
    let baseDemand: number;
    if (item.kind === "training-group") {
      baseDemand = computeTrainingGroupDemand(item.items.length);
    } else {
      const event = item.item.event;
      if (event.type === "MATCH") {
        baseDemand = computeMatchDemand(event);
      } else if (event.type === "TOURNAMENT") {
        const ext = findEventExtension(event.id, eventPresentation);
        baseDemand = computeTournamentDemand(ext?.participantAllocations);
      } else {
        baseDemand = computeEventDemand(event.type);
      }
    }
    return baseDemand * scale;
  });

  const pageDemandMax = resolveScreen1PageDemandMax(presentation);

  const { items: expandedItems, demands: expandedDemands } =
    expandOversizedTrainingGroups(rawDisplayList, rawItemDemands, pageDemandMax);

  function demandForDisplayItem(item: DisplayItem): number {
    const idx = expandedItems.indexOf(item);
    if (idx >= 0) return expandedDemands[idx] ?? 1;
    const scale = resolveCardDemandScale(item, presentation, studio);
    if (item.kind === "training-group") {
      return computeTrainingGroupDemand(item.items.length) * scale;
    }
    const event = item.item.event;
    if (event.type === "MATCH") {
      return computeMatchDemand(event) * scale;
    }
    if (event.type === "TOURNAMENT") {
      const ext = findEventExtension(event.id, eventPresentation);
      return computeTournamentDemand(ext?.participantAllocations) * scale;
    }
    return computeEventDemand(event.type) * scale;
  }

  const initialPages = paginateExpandedDisplayListWithPreferences(
    expandedItems,
    expandedDemands,
    { maxDemand: pageDemandMax, studio },
  );
  // Rotate overflow through the existing board pager, even on a single-event day.
  const pages: DisplayItem[][] = [];
  const offsets = new Map<number, number>();
  for (const page of initialPages) {
    pages.push(page);
    for (const entry of page) {
      if (entry.kind !== "event" || entry.item.event.type !== "TOURNAMENT") continue;
      const size = findEventExtension(entry.item.event.id, eventPresentation)?.participantAllocations?.length ?? 0;
      for (let start = TEAMS_PER_PAGE; start < size; start += TEAMS_PER_PAGE) {
        offsets.set(pages.length, start);
        pages.push([entry]);
      }
    }
  }
  const paginationContentKey = pages
    .map((page) =>
      page
        .map((item) =>
          item.kind === "training-group"
            ? item.items.map(({ event }) => event.id).join(",")
            : item.item.event.id,
        )
        .join(":"),
    )
    .join("|");

  const reportPagination = useEffectEvent(() => {
    previewPagination?.onPaginationStructureChange?.(
      pages.map((page) =>
        page.map((item) => ({
          key: resolveDisplayItemKey(item),
          label: resolveDisplayItemLabel(item),
          kind: item.kind,
          eventType:
            item.kind === "event" ? item.item.event.type : undefined,
        })),
      ),
    );
  });
  useEffect(() => {
    reportPagination();
  }, [paginationContentKey, previewPagination]);

  const clubLogoSrc = branding?.clubLogoSrc ?? null;
  const productLogoSrc = branding?.productLogoSrc ?? null;
  const venueHeaderBranding = resolveVenueHeaderBrandingInput(branding);

  // Static date fallback used only when currentTimeIso is absent.
  const staticDateLine =
    currentTimeIso == null ? formatDisplayDate(feed.displayDate) : null;

  // ── Page renderer (used for each page in the rotator) ────────────────────
  function renderPage(pageItems: DisplayItem[], pageIndex: number): ReactElement {
    const pageDemands = pageItems.map(demandForDisplayItem);
    const pageTotalDemand = pageDemands.reduce((sum, d) => sum + d, 0);
    const pageDensity = densityTier(pageTotalDemand);
    const pageLayoutMode = layoutModeTier(pageTotalDemand);
    const venuePresentationDensity = resolveVenuePresentationDensity(
      pageItems.length,
    );

    return (
      <ul
        key={pageIndex}
        className={styles.eventList}
        role="list"
        data-testid={pageIndex === 0 ? "event-list" : `event-list-page-${pageIndex}`}
        data-count={pageItems.length}
        data-density={pageDensity}
        data-layout-mode={pageLayoutMode}
        {...{ [VENUE_PRESENTATION_DENSITY_ATTR]: venuePresentationDensity }}
        style={
          {
            "--ib-page-demand-max": CARD_DEMAND_PAGE_MAX,
            "--ib-page-demand-total": pageTotalDemand,
            ...resolveVenueDensityEventListCssVars(venuePresentationDensity),
            ...resolveVenueDistanceEventListCssVars(
              venuePresentationDensity,
              pageItems.length,
            ),
          } as CSSProperties
        }
      >
        {pageItems.map((displayItem, j) => {
          const demand = pageDemands[j];
          const resolved = resolveCardPresentation(displayItem, presentation, studio);
          if (displayItem.kind === "training-group") {
            const trainingResolved = resolveCardPresentation(
              displayItem,
              presentation,
              studio,
            );
            return (
              <TrainingGroupCard
                key={displayItem.items.map((it) => it.event.id).join(":")}
                items={displayItem.items}
                timeZone={timeZone}
                theme={theme}
                demand={demand}
                clubName={clubNameUpper}
                clubLogoSrc={clubLogoSrc}
                showLogos={
                  trainingResolved.kind === "training"
                    ? trainingResolved.presentation.showLogos
                    : presentation.trainingShowLogos
                }
                cohortContinuation={displayItem.cohortContinuation === true}
                cardPresentation={
                  trainingResolved.kind === "training"
                    ? trainingResolved.presentation
                    : resolveTrainingCardPresentation(presentation, undefined)
                }
                venuePresentationDensity={venuePresentationDensity}
              />
            );
          }
          const { item } = displayItem;
          const extension = findEventExtension(item.event.id, eventPresentation);
          const allocs = extension?.participantAllocations;
          const participantAllocations =
            allocs !== undefined && allocs.length > 0 ? allocs : undefined;
          if (item.event.type === "TOURNAMENT" && participantAllocations?.length) {
            const event = item.event;
            const start = offsets.get(pageIndex) ?? 0;
            const total = participantAllocations.length;
            const from = formatTime(event.startAt, timeZone);
            const to = event.endAt ? formatTime(event.endAt, timeZone) : null;
            const logos = resolved.kind === "tournament"
              ? resolved.presentation.showLogos : presentation.tournamentShowLogos;
            return (
              <li key={event.id} className={cup.live} data-type="TOURNAMENT"
                style={{ flexGrow: demand }}>
                <div className={cup.block + " " + cup.eight}>
                  <div className={cup.clock}>
                    <b><ActivityIcon kind="TOURNAMENT" />TURNIER</b>
                    {from}
                    {to && to !== from && <small>bis {to}</small>}
                    <i>{event.displayTitle}</i>
                    <small>{[statusLabel(item.temporal), total + (total === 1 ? " Team" : " Teams"),
                      total > TEAMS_PER_PAGE ? (start / TEAMS_PER_PAGE + 1) + "/" + Math.ceil(total / TEAMS_PER_PAGE) : null
                    ].filter(Boolean).join(" · ")}</small>
                  </div>
                  <TournamentGrid pitch={event.allocation.pitchLabel} offset={start}
                    entries={participantAllocations.slice(start, start + TEAMS_PER_PAGE).map(team => {
                      const identity = resolveTournamentParticipantIdentity(team);
                      return {
                        id: team.id,
                        name: [identity.primary, identity.secondary].filter(Boolean).join(" · "),
                        room: team.dressingRoomLabel,
                        logo: <MatchClubLogo logoUrl={team.clubLogoUrl ?? null}
                          clubName={identity.primary} testId={`tournament-participant-logo-${team.id}`}
                          presentation="tournament" showLogos={logos} />,
                      };
                    })} />
                </div>
              </li>
            );
          }
          const cardStyle = resolveEventCardStyle(
            resolved,
            venuePresentationDensity,
          );
          const trainingCardStyle =
            item.event.type === "TRAINING" && resolved.kind !== "training"
              ? ({
                  "--ib-training-font-size": scaleVenuePresentationClamp(
                    TRAINING_FONT_SIZE_CSS[presentation.trainingFontSize].normal,
                    venuePresentationDensity,
                  ),
                } as CSSProperties)
              : {};
          return (
            <EventCard
              key={item.event.id}
              item={item}
              timeZone={timeZone}
              theme={theme}
              participantAllocations={participantAllocations}
              demand={demand}
              presentation={presentation}
              cardStyle={{ ...cardStyle, ...trainingCardStyle }}
              resolvedPresentation={resolved}
              tenantLogoUrl={clubLogoSrc}
              tenantClubName={tenant.name}
              venuePresentationDensity={venuePresentationDensity}
            />
          );
        })}
      </ul>
    );
  }

  return (
    <div
      className={`${styles.root} ${designStyles.active}`}
      data-testid="infoboard-screen1-root"
      data-theme={themeAttr}
      data-display-design={design.id}
      style={
        {
          "--board-accent":design.accent,
          "--board-art":artwork(design,theme==="LIGHT"),
          "--footer-art":artwork(design,theme==="LIGHT",true),
          "--ib-training-logo-size":
            TRAINING_LOGO_SIZE_CSS[presentation.trainingLogoSize],
          "--ib-match-logo-size": MATCH_LOGO_SIZE_CSS[presentation.matchLogoSize],
          "--ib-tournament-logo-size":
            TOURNAMENT_LOGO_SIZE_CSS[presentation.tournamentLogoSize],
          "--ib-training-font-size":
            TRAINING_FONT_SIZE_CSS[presentation.trainingFontSize].normal,
          "--ib-training-font-size-compact":
            TRAINING_FONT_SIZE_CSS[presentation.trainingFontSize].compact,
          "--ib-training-font-size-dense":
            TRAINING_FONT_SIZE_CSS[presentation.trainingFontSize].dense,
          "--ib-match-font-size":
            MATCH_FONT_SIZE_CSS[presentation.matchFontSize].primary,
          "--ib-match-opponent-font-size":
            MATCH_FONT_SIZE_CSS[presentation.matchFontSize].opponent,
          "--ib-tournament-font-size":
            TOURNAMENT_FONT_SIZE_CSS[presentation.tournamentFontSize],
        } as CSSProperties
      }
    >
      {/* ── Shared kiosk header (INFOBOARD-MAP-02) ──────────────────────── */}
      <KioskShellHeader
        clubLogoSrc={clubLogoSrc}
        clubName={tenant.name}
        initialTimeIso={currentTimeIso}
        timezone={timeZone}
        weather={showWeather ? weather : null}
        showTime={showTime}
        showDate={showDate}
        staticDateFallback={staticDateLine}
        subtitle={headerWelcomeSubtitle}
        subtitleEnabled={subtitleEnabled}
        shellTheme={shellTheme}
        subtitlePlacement={subtitlePlacement}
        liveClock={liveClock}
        liveWeather={liveClock}
        {...KIOSK_SHELL_HEADER_AMBIENT}
        venueHeaderBranding={venueHeaderBranding}
      />

      {/* ── Main: event list (demand-paginated, rotated when multi-page) ── */}
      <main
        className={styles.main}
        data-testid="infoboard-content-region"
        data-safe-page-capacity={pageDemandMax.toFixed(2)}
        data-has-page-heading={
          venueDisplayLight && pageHeadingText != null && pageHeadingText.length > 0
            ? "true"
            : undefined
        }
      >
        {venueDisplayLight && pageHeadingText !== null && pageHeadingText.length > 0 && (
          <div className={styles.boardTitle} data-testid="venue-page-heading">
            <span className={styles.boardTitleText}>{pageHeadingText.toUpperCase()}</span>
          </div>
        )}
        {visibleFeed.isEmpty && emptyPreview && !liveClock ? emptyPreview : visibleFeed.isEmpty ? (
          <div className={styles.emptyFull} data-testid="empty-state-full">
            <p className={styles.emptyFullMessage}>
              {visibleFeed.emptyStateReason === "DAY_COMPLETED"
                ? "Heute keine weiteren Trainings, Heimspiele oder Turniere."
                : "Heute sind keine Trainings, Heimspiele oder Turniere geplant."}
            </p>
          </div>
        ) : (
          <>
            <div className={cup.liveHeading}><ScheduleHeadings /></div>
            <InfoboardPageRotator
              intervalMs={12_000}
              contentKey={paginationContentKey}
              activePage={previewPagination?.activePage}
              onPageChange={previewPagination?.onPageChange}
              autoRotate={previewPagination?.autoRotate}
              onPageCountChange={previewPagination?.onPageCountChange}
            >
              {pages.map((pageItems, pageIndex) => renderPage(pageItems, pageIndex))}
            </InfoboardPageRotator>
          </>
        )}
      </main>

      {/* ── Shared kiosk footer (INFOBOARD-MAP-02) ──────────────────────── */}
      <KioskShellFooter
        productLogoSrc={productLogoSrc}
        announcement={announcement}
        {...KIOSK_SHELL_FOOTER_AMBIENT}
        shellTheme={shellTheme}
      />
    </div>
  );
}
