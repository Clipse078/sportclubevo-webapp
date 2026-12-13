/**
 * lib/tournaments/presentation.ts
 *
 * Shared date/time formatting for Tournament Center list rows.
 */

import { formatSceDateTileParts } from "@/lib/design-system/sce-date-tile";
import { getTournamentEffectiveEndAt } from "./operational-state";

export type TournamentDatePresentation = {
  weekdayShort: string;
  day: string;
  monthShort: string;
  timeLabel: string;
};

export function formatTournamentDatePresentation(
  startAt: string,
  endAt: string | null,
  locale: string,
  timeZone: string,
): TournamentDatePresentation {
  const start = new Date(startAt);
  const end = endAt ? new Date(endAt) : getTournamentEffectiveEndAt({ startAt, endAt });

  const { weekdayShort, day, monthShort } = formatSceDateTileParts(start, {
    locale,
    timezone: timeZone,
  });

  const timeFmt = new Intl.DateTimeFormat(locale, {
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });

  const startTime = timeFmt.format(start);
  const endTime = timeFmt.format(end);
  const sameDay =
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(start) ===
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(end);

  const timeLabel =
    endAt && sameDay && startTime !== endTime ? `${startTime}–${endTime}` : startTime;

  return { weekdayShort, day, monthShort, timeLabel };
}

/** Operational agenda group label, e.g. `SA · 19. SEPTEMBER`. */
export function formatTournamentAgendaDateHeading(
  dateKey: string,
  locale: string,
  timeZone: string,
): string {
  const parsed = new Date(`${dateKey}T12:00:00.000Z`);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone })
    .format(parsed)
    .replace(/\.$/, "")
    .toUpperCase();
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone }).format(parsed);
  const month = new Intl.DateTimeFormat(locale, { month: "long", timeZone })
    .format(parsed)
    .toUpperCase();
  return `${weekday} · ${day}. ${month}`;
}

export function formatTournamentAgendaMonthHeading(
  monthKey: string,
  locale: string,
  timeZone: string,
): string {
  const [year, month] = monthKey.split("-").map(Number);
  const parsed = new Date(Date.UTC(year!, month! - 1, 15, 12));
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone,
  })
    .format(parsed)
    .toUpperCase();
}

export const TOURNAMENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Entwurf",
  SCHEDULED: "Geplant",
  LIVE: "Live",
  COMPLETED: "Abgeschlossen",
  CANCELLED: "Storniert",
  POSTPONED: "Verschoben",
  ARCHIVED: "Archiviert",
};
