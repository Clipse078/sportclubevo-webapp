import {
  OPERATIONAL_ACTION_ACCENT_CLASS,
  OPERATIONAL_ACTION_NEUTRAL_CLASS,
} from "@/components/ui/operational-action-button-classes";

/**
 * Shared desktop row geometry for Match Squad player rows.
 *
 * R2.1 used `auto` for the action track — each `<ul>` is its own grid, so track
 * widths were computed per section (Aufgeboten vs Weitere Kaderspieler). Wider
 * action content in Aufgeboten shifted the status column start relative to the
 * other section. R2.2 uses fixed player | status | action tracks and always
 * renders the action cell (even when empty).
 */
export const MATCH_SQUAD_PLAYER_ROW_LAYOUT = "match-squad-player-row-grid" as const;

/** Fixed tracks: flexible player · status · squad action (never `auto`). */
export const MATCH_SQUAD_PLAYER_ROW_GRID_CLASS =
  "grid grid-cols-2 gap-x-2 gap-y-2 py-3 lg:grid-cols-[minmax(0,1fr)_12rem_8.5rem_7.5rem] lg:items-center lg:gap-x-3";

export const MATCH_SQUAD_PLAYER_ROW_PLAYER_COLUMN_CLASS = "col-span-2 flex min-w-0 items-center gap-3 lg:col-span-1";

export const MATCH_SQUAD_PLAYER_ROW_STATUS_COLUMN_CLASS =
  "col-span-2 flex min-w-0 flex-wrap lg:col-span-1 items-center gap-1 lg:flex-col lg:items-start";

export const MATCH_SQUAD_PLAYER_ROW_ACTION_COLUMN_CLASS =
  "flex min-h-9 min-w-0 items-center justify-end max-lg:empty:hidden [&>button]:min-h-11 [&>button]:w-full [&>button]:justify-center [&>button]:rounded-xl [&>button]:gap-1.5 max-sm:[&>button]:px-1 [&>button]:focus-visible:ring-2 [&>button]:focus-visible:ring-[var(--sce-primary)]";

/** @deprecated Prefer OPERATIONAL_ACTION_ACCENT_CLASS — kept for row tests/imports. */
export const MATCH_SQUAD_PLAYER_ROW_AUFBIETEN_CLASS = OPERATIONAL_ACTION_ACCENT_CLASS;

/** @deprecated Prefer OPERATIONAL_ACTION_NEUTRAL_CLASS — kept for row tests/imports. */
export const MATCH_SQUAD_PLAYER_ROW_ENTFERNEN_CLASS = OPERATIONAL_ACTION_NEUTRAL_CLASS;
