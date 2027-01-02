import type { PrismaClient } from "@prisma/client";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { ownAccountActiveMembershipWhere, ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { attendanceRoster, teamAttendanceRecords } from "@/lib/attendance/team-read-scope";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { zonedDateKey } from "@/lib/weekplanner/date";
import { courseExceptions } from "./course-exceptions";

type Evidence = Parameters<typeof courseExceptions>[1][number];
type AuthorisedLesson = Omit<Evidence, "attendance"> & { coordinatorUserId: string };
const unavailable = () => new Error("Kursnachweise nicht verfügbar.");

/** Internal, one held lesson. Only a trusted course resolver may supply the
 * independently authorised coordinator, dated roster and credential evidence.
 * Never accept these from a request. No export authority or eligibility claim.
 * The live team filter limits which records can count, never who was expected. */
export async function reviewCourseAttendance(
  db: Pick<PrismaClient, "$transaction">, lesson: AuthorisedLesson, reviewThrough: string,
) {
  const session = await getRequestAuthSession();
  const actor = ownAccountMembershipScope(session?.user ?? {});
  const { tenantId, teamSeasonId, trainingSeriesId, sessionId, expectedPersonIds } = lesson;
  if (!actor || actor.tenantId !== tenantId || actor.userId !== lesson.coordinatorUserId ||
      !sessionId || !teamSeasonId || !trainingSeriesId) throw unavailable();
  const { userId } = actor;
  return db.$transaction(async tx => {
    const membership = await tx.tenantMembership.findFirst({
      where: ownAccountActiveMembershipWhere(actor), select: { tenant: { select: { key: true } } },
    });
    if (!membership) throw unavailable();
    const rights = await readFreshRecordSources(tx, { tenantId, userId, tenantKey: membership.tenant.key });
    if (!rights || ![P.TEAMS_VIEW, P.TRAININGS_VIEW, P.PEOPLE_VIEW].every(key =>
      rights.tenant.includes(key) && !rights.denied.has(key))) throw unavailable();
    // Match attendance eligibility. A real reschedule retains SCHEDULED.
    const row = await tx.trainingSession.findFirst({
      where: {
        id: sessionId, tenantId, teamSeasonId, trainingSeriesId, status: "SCHEDULED",
        teamSeason: { ...currentTeamSeasonWhere(), status: "ACTIVE", team: { tenantId, isActive: true } },
        trainingSeries: { tenantId, teamSeasonId, planningStage: "APPROVED", archivedAt: null, status: { not: "ARCHIVED" } },
      },
      select: { date: true, overrideDate: true, timezone: true,
        trainingSeries: { select: { validFrom: true, validUntil: true } },
        teamSeason: { select: { season: { select: { startDate: true, endDate: true } } } },
        startAt: true, endAt: true, overrideStartAt: true, overrideEndAt: true },
    });
    if (!row || !row.timezone || !!row.overrideStartAt !== !!row.overrideEndAt ||
        (row.overrideDate && !row.overrideStartAt)) throw unavailable();
    const start = row.overrideStartAt ?? row.startAt;
    const end = row.overrideEndAt ?? row.endAt;
    // The recurrence belongs to the original series day. A reschedule must
    // keep the complete lesson inside the season, including on DST changes.
    const key = (value: Date) => value.toISOString().slice(0,10);
    const { validFrom, validUntil } = row.trainingSeries;
    const { startDate, endDate } = row.teamSeason.season;
    if ((validFrom && key(row.date) < key(validFrom)) || (validUntil && key(row.date) > key(validUntil)) ||
        +end > Date.now() || +end <= +start || key(row.overrideDate ?? row.date) !== lesson.effectiveDay ||
        lesson.effectiveDay < key(startDate) || lesson.effectiveDay > key(endDate)) throw unavailable();
    try {
      if (zonedDateKey(start, row.timezone) !== lesson.effectiveDay ||
          zonedDateKey(new Date(+end - 1), row.timezone) > key(endDate)) throw unavailable();
    } catch { throw unavailable(); }

    // An unreadable historical record is not evidence of missing attendance.
    // Compare only the authorised lesson list, never add new squad members.
    const visible = expectedPersonIds?.length ? await tx.playerSquadMember.count({
      where: { ...attendanceRoster(tenantId, teamSeasonId), personId: { in: [...expectedPersonIds] } },
    }) : 0;
    const roster = expectedPersonIds && visible === expectedPersonIds.length ? expectedPersonIds : null;
    const attendance = roster?.length ? await tx.attendanceRecord.findMany({
      where: {
        ...teamAttendanceRecords(tenantId, teamSeasonId, { eventKind: "TRAINING", trainingSessionId: sessionId }),
        personId: { in: [...roster] },
      },
      select: { tenantId: true, teamSeasonId: true, trainingSessionId: true, personId: true, status: true },
    }) : [];
    const records = attendance.map(record => {
      if (record.trainingSessionId !== sessionId) throw unavailable();
      return { ...record, trainingSessionId: sessionId };
    });
    return courseExceptions({ tenantId, teamSeasonId, trainingSeriesId }, [{ ...lesson, expectedPersonIds: roster, attendance: records }], reviewThrough);
  }, { isolationLevel: "RepeatableRead" });
}
