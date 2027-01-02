/**
 * Canonical Tenant Runtime Formatters — Slice 10.5
 *
 * Single source of truth for all tenant-context-aware formatting.
 * No other file in the codebase may define its own date/time/currency/season
 * formatter that accepts or derives from tenant configuration.
 *
 * ─── How to use ────────────────────────────────────────────────────────────
 *
 * 1. Server components / API routes:
 *    Pass the full TenantContext (superset of TenantFormatConfig) directly:
 *
 *    import { formatDate } from "@/lib/tenant-runtime/formatters";
 *    const ctx = await getCurrentTenantContext();
 *    const label = formatDate(record.createdAt, ctx);  // ctx satisfies TenantFormatConfig
 *
 * 2. Client components receiving string props from the server:
 *
 *    import { formatDate } from "@/lib/tenant-runtime/formatters";
 *    // props: locale?: string; timezone?: string
 *    const label = formatDate(record.createdAt, { locale, timezone });
 *
 * ─── Fallbacks ─────────────────────────────────────────────────────────────
 *
 * All functions are null-safe. When a config field is null/undefined the
 * function falls back to a safe platform default:
 *   locale   → "de-CH"
 *   timezone → "Europe/Zurich"
 *   currency → "CHF"
 *   seasonTransitionMonth → 8  (August)
 *   seasonTransitionDay   → 1
 *
 * Intl failures (invalid locale/tz) are caught and produce a raw ISO fallback.
 *
 * ─── Client safety ─────────────────────────────────────────────────────────
 *
 * This module is pure (Intl only). No prisma, no next/headers, no next/server.
 * It is safe to import from client components.
 *
 * ─── Canonical function list ───────────────────────────────────────────────
 *
 *   formatDate(date, cfg, opts?)     "03. Juni 2026"
 *   formatDateShort(date, cfg)       "03.06.2026"
 *   formatDateTime(date, cfg)        "3. Juni 2026 um 12:30"
 *   formatDateTimeCompact(date, cfg) "03.06.2026 · 12:30"
 *   formatTime(date, cfg)            "10:00"
 *   formatTodayDate(cfg)             "Mittwoch, 03. Juni 2026"
 *   formatCurrency(amount, cfg)      "CHF 1'234.50"
 *   getCurrentSeasonLabel(cfg, now?) "2025/2026"
 */

// ── Config type ───────────────────────────────────────────────────────────────

/**
 * Minimal config required by the formatters.
 * The full TenantContext (server-side) is a superset of this type and can be
 * passed directly. Client components pass plain string props instead.
 */
export type TenantFormatConfig = {
  locale?: string | null;
  timezone?: string | null;
  currency?: string | null;
  /** 1-based month (1=Jan…12=Dec). Defaults to 8 (August). */
  seasonTransitionMonth?: number | null;
  /** Day within seasonTransitionMonth. Defaults to 1. */
  seasonTransitionDay?: number | null;
};

// ── Internal resolvers ────────────────────────────────────────────────────────

/** Default BCP-47 locale for number/currency/date formatting when tenant locale is unset. */
export const PLATFORM_FORMATTING_LOCALE = "de-CH";

const PLATFORM_TIMEZONE = "Europe/Zurich";
const PLATFORM_CURRENCY = "CHF";
const PLATFORM_SEASON_TRANSITION_MONTH = 8;
const PLATFORM_SEASON_TRANSITION_DAY = 1;

function locale(cfg: TenantFormatConfig): string {
  return resolveFormattingLocale(cfg);
}

/**
 * Resolves the tenant's formatting locale (grouping, decimals, dates).
 * Independent of next-intl translation locale and of stored currency.
 */
export function resolveFormattingLocale(cfg: Pick<TenantFormatConfig, "locale">): string {
  const trimmed = cfg.locale?.trim();
  return trimmed ? trimmed : PLATFORM_FORMATTING_LOCALE;
}

function timezone(cfg: TenantFormatConfig): string {
  return cfg.timezone ?? PLATFORM_TIMEZONE;
}

function currency(cfg: TenantFormatConfig): string {
  return cfg.currency ?? PLATFORM_CURRENCY;
}

function toDate(value: Date | string): Date {
  return typeof value === "string" ? new Date(value) : value;
}

// ── Date & time formatters ────────────────────────────────────────────────────

/**
 * Long date: "03. Juni 2026"
 * Pass custom Intl.DateTimeFormatOptions to override individual fields.
 */
export function formatDate(
  date: Date | string,
  cfg: TenantFormatConfig,
  options?: Intl.DateTimeFormatOptions,
): string {
  try {
    const formatter = options === undefined ? standardDateFormatter(cfg, "long") : new Intl.DateTimeFormat(locale(cfg), {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: timezone(cfg),
      ...options,
    });
    return formatter.format(toDate(date));
  } catch {
    return toDate(date).toISOString().split("T")[0];
  }
}

// Keep only formatting rules, never tenant records or formatted values.
const standardDateFormatters = new Map<string, Intl.DateTimeFormat>();

type StandardDateFormat = "date" | "time" | "long" | "datetime" | "today";
const STANDARD_DATE_OPTIONS: Record<StandardDateFormat, Intl.DateTimeFormatOptions> = {
  date: { day: "2-digit", month: "2-digit", year: "numeric" },
  time: { hourCycle: "h23", hour: "2-digit", minute: "2-digit" },
  long: { day: "2-digit", month: "long", year: "numeric" },
  datetime: { hourCycle: "h23", dateStyle: "long", timeStyle: "short" },
  today: { weekday: "long", day: "2-digit", month: "long", year: "numeric" },
};

function standardDateFormatter(cfg: TenantFormatConfig, kind: StandardDateFormat) {
  const language = locale(cfg);
  const timeZone = timezone(cfg);
  const key = JSON.stringify([language, timeZone, kind]);
  const hit = standardDateFormatters.get(key);
  if (hit) return hit;
  const formatter = new Intl.DateTimeFormat(language, { ...STANDARD_DATE_OPTIONS[kind], timeZone });
  if (standardDateFormatters.size >= 32) {
    const oldest = standardDateFormatters.keys().next().value;
    if (oldest !== undefined) standardDateFormatters.delete(oldest);
  }
  standardDateFormatters.set(key, formatter);
  return formatter;
}

/** Calendar-day number for local date differences, independent of DST and device timezone. */
export function tenantCalendarDay(date: Date | string, cfg: Pick<TenantFormatConfig, "timezone">): number {
  const instant = toDate(date);
  if (!Number.isFinite(instant.getTime())) return NaN;
  try {
    const parts = standardDateFormatter({ ...cfg, locale: "de-CH" }, "date").formatToParts(instant);
    const part = (name: string) => Number(parts.find(p => p.type === name)?.value);
    return Date.UTC(part("year"), part("month") - 1, part("day")) / 86400000;
  } catch {
    // Match formatDateShort's UTC fallback when the configured timezone is invalid.
    return Math.floor(instant.getTime() / 86400000);
  }
}

/**
 * Short date: "03.06.2026"
 */
export function formatDateShort(date: Date | string, cfg: TenantFormatConfig): string {
  try {
    return standardDateFormatter(cfg, "date").format(toDate(date));
  } catch {
    return toDate(date).toISOString().split("T")[0];
  }
}

/**
 * Long date + time: "3. Juni 2026 um 12:30"
 */
export function formatDateTime(date: Date | string, cfg: TenantFormatConfig): string {
  try {
    return standardDateFormatter(cfg, "datetime").format(toDate(date));
  } catch {
    return toDate(date).toISOString();
  }
}

/**
 * Compact date + time: "03.06.2026 · 12:30"
 *
 * REGISTRATION-01D: used wherever an exact, never-hidden timestamp must be
 * shown alongside a relative-time label (e.g. "Heute", "Vor 4 Tagen").
 */
export function formatDateTimeCompact(date: Date | string, cfg: TenantFormatConfig): string {
  return `${formatDateShort(date, cfg)} · ${formatTime(date, cfg)}`;
}

/**
 * Time only: "10:00"
 */
export function formatTime(date: Date | string, cfg: TenantFormatConfig): string {
  try {
    return standardDateFormatter(cfg, "time").format(toDate(date));
  } catch {
    return toDate(date).toISOString().slice(11, 16);
  }
}

/**
 * Today's date with weekday: "Mittwoch, 03. Juni 2026"
 */
export function formatTodayDate(cfg: TenantFormatConfig): string {
  try {
    return standardDateFormatter(cfg, "today").format(new Date());
  } catch {
    return new Date().toISOString().split("T")[0];
  }
}

// ── Currency formatter ────────────────────────────────────────────────────────

/**
 * Currency: "CHF 1'234.50"
 */
export function formatCurrency(amount: number, cfg: TenantFormatConfig): string {
  try {
    return new Intl.NumberFormat(locale(cfg), {
      style: "currency",
      currency: currency(cfg),
    }).format(amount);
  } catch {
    return `${currency(cfg)} ${amount.toFixed(2)}`;
  }
}

// ── Season label ──────────────────────────────────────────────────────────────

/**
 * Current season label: "2025/2026"
 *
 * Uses cfg.seasonTransitionMonth (1-based) and cfg.seasonTransitionDay to
 * determine which season year a date belongs to. Same algorithm as
 * lib/tenants/season-boundary.ts getSeasonStartYearFromDate().
 */
export function getCurrentSeasonLabel(
  cfg: TenantFormatConfig,
  now: Date | string = new Date(),
): string {
  const d = toDate(now);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1; // 1-based
  const day = d.getUTCDate();

  const tm = cfg.seasonTransitionMonth ?? PLATFORM_SEASON_TRANSITION_MONTH;
  const td = cfg.seasonTransitionDay ?? PLATFORM_SEASON_TRANSITION_DAY;

  const startYear =
    month > tm || (month === tm && day >= td) ? year : year - 1;
  return `${startYear}/${startYear + 1}`;
}
