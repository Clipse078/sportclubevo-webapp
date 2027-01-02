import type { Registration, TrainingSession, WaitingListEntry } from "@prisma/client";

type Entry = Pick<WaitingListEntry, "id" | "tenantId" | "registrationId" | "personId" |
  "scopeType" | "teamSeasonId" | "status" | "updatedAt">;
type Intake = Pick<Registration, "id" | "tenantId" | "type" | "status" | "personId" | "updatedAt">;
type Session = Pick<TrainingSession, "id" | "tenantId" | "teamSeasonId" | "status" | "updatedAt" |
  "date" | "overrideDate" | "startAt" | "endAt" | "overrideStartAt" | "overrideEndAt" | "timezone">;

type Scope = {
  tenantId: string;
  teamSeasonId: string;
  entry: Entry;
  intake: Intake;
  sessions: readonly Session[];
  season: { startDate: Date; endDate: Date };
  expiresAt: Date;
};

const unavailable = () => new Error("Probetraining nicht mehr verfügbar. Bitte Termine und Warteliste prüfen.");
const time = (date: Date) => {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw unavailable();
  return date.getTime();
};

/** Internal projection only. Always pass freshly authorised, active team-season
 * and series records from a single tenant snapshot. No row or revision here
 * proves actor authority, seat availability or consent. Never expose the
 * snapshot to a guardian. Deadlines come from the server, never a form. */
function snapshot(scope: Scope, phase: "prepare" | "choose", now: Date) {
  const { tenantId, teamSeasonId, entry, intake, sessions, expiresAt } = scope;
  if (!tenantId || !teamSeasonId || !entry.id || !intake.id ||
      tenantId !== entry.tenantId || tenantId !== intake.tenantId ||
      entry.scopeType !== "TEAM_SEASON" || entry.teamSeasonId !== teamSeasonId ||
      entry.registrationId !== intake.id || entry.personId !== intake.personId ||
      intake.type !== "PROBETRAINING" || intake.status !== "WAITING" ||
      (phase === "prepare" ? !["WAITING", "CONTACTED"].includes(entry.status) : entry.status !== "OFFERED") ||
      sessions.length !== 2 || time(now) >= time(expiresAt)) throw unavailable();

  const firstDay = new Date(time(scope.season.startDate)).toISOString().slice(0, 10);
  const lastDay = new Date(time(scope.season.endDate)).toISOString().slice(0, 10);
  const options = sessions.map(session => {
    if (!session.id || session.tenantId !== tenantId || session.teamSeasonId !== teamSeasonId ||
        session.status !== "SCHEDULED" || !session.timezone ||
        (session.overrideStartAt === null) !== (session.overrideEndAt === null)) throw unavailable();
    const start = time(session.overrideStartAt ?? session.startAt);
    const end = time(session.overrideEndAt ?? session.endAt);
    if (start <= time(expiresAt) || end <= start) throw unavailable();
    let day: string;
    try {
      const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: session.timezone,
        year: "numeric", month: "2-digit", day: "2-digit" });
      day = localDay.format(start);
      // The end is exclusive. Midnight exactly after the last local day is valid.
      if (day < firstDay || day > lastDay || localDay.format(end - 1) > lastDay) throw unavailable();
    } catch { throw unavailable(); }
    // The calendar uses an explicit date key while invitations use the
    // effective instant. Reject a torn move at both preparation and choice.
    const calendarDay = new Date(time(session.overrideDate ?? session.date)).toISOString().slice(0,10);
    if (day !== calendarDay || (session.overrideDate !== null && session.overrideStartAt === null)) throw unavailable();
    return { id: session.id, start, end, timezone: session.timezone, day, updated: time(session.updatedAt) };
  }).sort((a,b) => a.start - b.start);
  const [first, second] = options;
  if (first.id === second.id || first.timezone !== second.timezone || first.day === second.day ||
      first.end > second.start) throw unavailable();

  // Internal equality marker for the persisted terms. Entry.updatedAt changes
  // on OFFERED, so compare the post-write entry version separately at choice.
  const terms = JSON.stringify([tenantId, teamSeasonId, entry.id, intake.id, intake.personId,
    time(intake.updatedAt), time(expiresAt), options]);
  return { terms, options, entryVersion: time(entry.updatedAt) };
}

export function prepareTrialWindow(scope: Scope, now: Date) {
  return snapshot(scope, "prepare", now);
}

/** Validate against the server-stored offer after an independent guardian
 * check. The caller must still atomically claim the place and consume the
 * offer with a conditional version check. No mutation or allocation here. */
export function checkTrialChoice(scope: Scope, now: Date, stored: {
  terms: string; offeredEntryVersion: number; consumedAt: Date | null;
}, selectedId: string) {
  const current = snapshot(scope, "choose", now);
  if (stored.consumedAt !== null || stored.terms !== current.terms ||
      stored.offeredEntryVersion !== current.entryVersion ||
      !current.options.some(option => option.id === selectedId)) throw unavailable();
  return { entryId: scope.entry.id, sessionId: selectedId, entryVersion: current.entryVersion };
}
