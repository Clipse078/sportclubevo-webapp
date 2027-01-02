import type { AttendanceStatus } from "@prisma/client";

type Scope = { tenantId: string; teamSeasonId: string; trainingSeriesId: string };
type Day = string;
type SessionEvidence = Scope & {
  sessionId: string;
  effectiveDay: Day;
  expectedPersonIds: readonly string[] | null;
  attendance: readonly {
    tenantId: string; teamSeasonId: string; trainingSessionId: string;
    personId: string; status: AttendanceStatus;
  }[];
  leaderPersonId: string | null;
  // Only a credential explicitly verified for this course belongs here.
  // A generic certificate or availability in #1281 is insufficient.
  credential: {
    tenantId: string; personId: string; issueDay: Day | null; expiryDay: Day | null;
  } | null;
};

type Gap = "ROSTER_UNKNOWN" | "ATTENDANCE_MISSING" | "LEADER_MISSING" |
  "CREDENTIAL_REVIEW" | "CREDENTIAL_EXPIRED" | "CREDENTIAL_EXPIRING";
const invalid = () => new Error("Kursnachweise prüfen.");
function checkDay(day: Day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0,10) !== day) throw invalid();
}

/** Internal computation on a server-authorised course snapshot. No route,
 * export, official submission, inferred qualification or eligibility result.
 * The caller supplies club-calendar days, the review horizon and the roster
 * for each held session. Never substitute today's roster for past sessions. */
export function courseExceptions(scope: Scope, sessions: readonly SessionEvidence[], reviewThrough: Day) {
  if (!scope.tenantId || !scope.teamSeasonId || !scope.trainingSeriesId || !sessions.length) throw invalid();
  checkDay(reviewThrough);
  const seen = new Set<string>();
  const rows: { sessionId: string; day: Day; gap: Gap; count: number }[] = [];
  for (const session of sessions) {
    const { tenantId, teamSeasonId, sessionId, effectiveDay, leaderPersonId, credential } = session;
    if (tenantId !== scope.tenantId || teamSeasonId !== scope.teamSeasonId ||
        session.trainingSeriesId !== scope.trainingSeriesId || !sessionId || seen.has(sessionId)) throw invalid();
    seen.add(sessionId);
    checkDay(effectiveDay);
    const add = (gap: Gap, count = 1) => rows.push({ sessionId, day: effectiveDay, gap, count });
    const expected = new Set(session.expectedPersonIds);
    if (expected.has("") || expected.size !== (session.expectedPersonIds?.length ?? 0)) throw invalid();
    const records = new Map<string, AttendanceStatus>();
    for (const record of session.attendance) {
      if (record.tenantId !== tenantId || record.teamSeasonId !== teamSeasonId ||
          record.trainingSessionId !== sessionId || !record.personId || records.has(record.personId)) throw invalid();
      records.set(record.personId, record.status);
    }
    if (!expected.size) add("ROSTER_UNKNOWN");
    else {
      const missing = [...expected].filter(id =>
        !["PRESENT","ABSENT","EXCUSED","INJURED"].includes(records.get(id) ?? "OPEN")).length;
      if (missing) add("ATTENDANCE_MISSING", missing);
    }
    if (credential && (credential.tenantId !== tenantId || credential.personId !== leaderPersonId)) throw invalid();
    if (!leaderPersonId?.trim()) { add("LEADER_MISSING"); continue; }
    if (!credential?.expiryDay) { add("CREDENTIAL_REVIEW"); continue; }
    const { issueDay, expiryDay } = credential;
    checkDay(expiryDay);
    if (issueDay) checkDay(issueDay);
    if (!issueDay || issueDay > effectiveDay || issueDay > expiryDay) add("CREDENTIAL_REVIEW");
    else if (expiryDay < effectiveDay) add("CREDENTIAL_EXPIRED");
    else if (expiryDay <= reviewThrough || expiryDay === effectiveDay) add("CREDENTIAL_EXPIRING");
  }
  return rows.sort((a,b) => a.day.localeCompare(b.day) || a.sessionId.localeCompare(b.sessionId));
}
