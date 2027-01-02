import { zonedDateKey } from "@/lib/weekplanner/date";
import type { PrismaClient } from "@prisma/client";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { ownAccountMembershipScope, ownAccountActiveMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { currentTrainerAllocationWhere } from "@/lib/teams/current-trainer-scope";

type Session = { teamId: string; teamSeasonId: string; sessionId: string };
type Block = { drillId: string; revision: number; minutes: number };
export type ClubDrill = {
  tenantId: string; id: string; revision: number; approved: boolean;
  title: string; minAge: number; maxAge: number;
  equipment: readonly string[]; points: readonly string[];
};

const unavailable = () => new Error("Trainingsinhalt nicht verfügbar.");
const validText = (s: string) => typeof s === "string" && !!s.trim() && s.length <= 240;
const validItems = (items: readonly string[]) =>
  Array.isArray(items) && items.length <= 20 && Array.from(items).every(validText);

/** Server only. Resolve shared content from a trusted club library, never
 * from the request. A saved sequence holds only drill IDs, revisions and
 * durations. Re-read the target session and assignments for every reuse.
 * No attendance, private notes or assessments are read or copied. */
export async function previewTrainingContent(
  db: Pick<PrismaClient, "$transaction">,
  target: Session,
  library: readonly ClubDrill[],
  sequence: readonly Block[],
) {
  const session = await getRequestAuthSession();
  const scope = ownAccountMembershipScope(session?.user ?? {});
  const { teamId, teamSeasonId, sessionId } = target;
  if (!scope || ![teamId,teamSeasonId,sessionId].every(validText) ||
      !sequence.length || sequence.length > 60) throw unavailable();
  const { tenantId, userId } = scope;
  return db.$transaction(async tx => {
    const member = await tx.tenantMembership.findFirst({
      where: ownAccountActiveMembershipWhere(scope), select: { tenant: { select: { key: true } } },
    });
    if (!member) throw unavailable();
    const tenantKey = member.tenant.key;
    const rights = await readFreshRecordSources(tx, { tenantId, tenantKey, userId });
    if (!rights || ![P.TEAMS_VIEW, P.TRAININGS_VIEW].every(key =>
      rights.tenant.includes(key) && !rights.denied.has(key))) throw unavailable();

    // A real reschedule retains SCHEDULED and overrides the instants.
    // MOVED is a non-actionable occurrence even with old overrides.
    const training = await tx.trainingSession.findFirst({
      where: {
        id: sessionId, tenantId, teamSeasonId, status: "SCHEDULED",
        trainingSeries: { tenantId, teamSeasonId, archivedAt: null, status: "ACTIVE", planningStage: "APPROVED" },
        teamSeason: { teamId, trainerTeamMembers: { some: currentTrainerAllocationWhere({
          tenantId, tenantKey, userId, teamId, teamSeasonId,
        }) } },
      },
      select: {
        date:true, overrideDate:true, timezone:true, startAt:true, endAt:true,
        overrideStartAt:true, overrideEndAt:true,
        trainingSeries:{ select:{ validFrom:true, validUntil:true } },
        teamSeason:{ select:{ season:{ select:{ startDate:true, endDate:true } } } },
      },
    });
    if (!training || !!training.overrideStartAt !== !!training.overrideEndAt ||
        (training.overrideDate && !training.overrideStartAt)) throw unavailable();
    const start = +(training.overrideStartAt ?? training.startAt);
    const end = +(training.overrideEndAt ?? training.endAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !training.timezone) throw unavailable();

    // Series bounds apply to the original recurrence key. A moved session
    // must match the published local day and stay in its authorised season.
    const key = (day:Date) => day.toISOString().slice(0,10);
    const original = key(training.date);
    const effectiveDay = key(training.overrideDate ?? training.date);
    const { validFrom, validUntil } = training.trainingSeries;
    const { startDate, endDate } = training.teamSeason.season;
    if ((validFrom && original < key(validFrom)) || (validUntil && original > key(validUntil)) ||
        effectiveDay < key(startDate) || effectiveDay > key(endDate)) throw unavailable();
    try {
      if (zonedDateKey(new Date(start), training.timezone) !== effectiveDay ||
          zonedDateKey(new Date(end - 1), training.timezone) > key(endDate)) throw unavailable();
    } catch { throw unavailable(); }

    const drills = new Map<string, ClubDrill>();
    for (const drill of library) {
      if (drill.tenantId !== tenantId || drill.approved !== true) continue;
      if (drills.has(drill.id)) throw unavailable();
      drills.set(drill.id, drill);
    }
    let cursor = start;
    const blocks = Array.from(sequence, block => {
      const drill = drills.get(block.drillId);
      if (!drill || !validText(drill.id) || !Number.isSafeInteger(block.revision) ||
          block.revision < 1 || block.revision !== drill.revision ||
          !Number.isSafeInteger(block.minutes) || block.minutes <= 0 ||
          !Number.isSafeInteger(drill.minAge) || !Number.isSafeInteger(drill.maxAge) ||
          drill.minAge < 0 || drill.maxAge < drill.minAge || !validText(drill.title) ||
          !validItems(drill.equipment) || !validItems(drill.points)) throw unavailable();
      const from = cursor;
      cursor += block.minutes * 60_000;
      if (cursor > end) throw new Error("Die Übungen dauern länger als das Training.");
      return {
        drillId: drill.id, revision: drill.revision, minutes: block.minutes,
        title: drill.title, minAge: drill.minAge, maxAge: drill.maxAge,
        equipment: [...drill.equipment], points: [...drill.points],
        from: new Date(from).toISOString(), until: new Date(cursor).toISOString(),
      };
    });
    return {
      blocks, remainingMinutes: (end - cursor) / 60_000,
      reusable: blocks.map(({ drillId, revision, minutes }) => ({ drillId, revision, minutes })),
    };
  }, { isolationLevel: "RepeatableRead" });
}
