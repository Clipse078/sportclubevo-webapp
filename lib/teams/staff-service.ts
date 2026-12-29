import type { Prisma } from "@prisma/client";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "./current-season";
import type { StaffCommand, StaffRow } from "./staff";

type Scope = { tenantId: string; teamId: string; teamSeasonId?: string };
function scope({ tenantId, teamId, teamSeasonId }: Scope) {
  return {
    teamSeason: {
      id: teamSeasonId, teamId, team: { tenantId, isActive: true },
      status: "ACTIVE" as const, ...currentTeamSeasonWhere(),
    },
    person: { tenantId, isActive: true },
  };
}

function code(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : null;
}

export async function listStaff(input: Required<Scope>): Promise<StaffRow[] | null> {
  try {
    const rows = await prisma.teamStaffAssignment.findMany({
      where: scope(input),
      select: {
        id: true, revision: true, role: true, personId: true,
        readDocuments: true, recordAttendance: true,
        person: { select: { displayName: true, firstName: true, lastName: true, imageUrl: true } },
      },
      orderBy: [{ person: { lastName: "asc" } }, { person: { firstName: "asc" } }, { role: "asc" }],
    });
    return rows.map(({ person, ...row }) => ({
      ...row, name: person.displayName || [person.firstName, person.lastName].join(" "),
      imageUrl: person.imageUrl,
    }));
  } catch (error) {
    if (code(error) === "P2021") return null;
    throw error;
  }
}

export async function hasStaffAccess(input: Scope & { userId: string; membershipId?: string }, key: "readDocuments" | "recordAttendance") {
  const { tenantId, userId } = input;
  if (!userId || !tenantId || !input.teamId || (key === "recordAttendance" && !input.teamSeasonId)) return false;
  const filter = scope(input);
  try {
    const grant = await prisma.teamStaffAssignment.findFirst({
      where: { ...filter, person: { ...filter.person, userId }, [key]: true },
      select: { id: true },
    });
    return !!grant && !!await prisma.tenantMembership.findFirst({
      where: { ...(input.membershipId !== undefined ? { id: input.membershipId } : {}),
        tenantId, userId, isActive: true, tenant: { status: "ACTIVE" }, user: { isActive: true } },
      select: { id: true },
    });
  } catch (error) {
    if (code(error) === "P2021") return false;
    throw error;
  }
}

type StaffScope = Required<Scope> & { membershipId?: string };

async function currentStaffManager(tx: Prisma.TransactionClient, input: StaffScope, actor: string) {
  if (!actor || !input.membershipId || !input.tenantId || !input.teamId || !input.teamSeasonId) return false;
  const [club] = await tx.$queryRaw<{ key: string }[]>`
    SELECT c.key FROM "TenantMembership" m
    JOIN "User" u ON u.id = m."userId" AND u."isActive"
    JOIN "Tenant" c ON c.id = m."tenantId" AND c.status = 'ACTIVE'
    WHERE m.id = ${input.membershipId} AND m."isActive"
      AND m."tenantId" = ${input.tenantId} AND m."userId" = ${actor}
    FOR SHARE`;
  if (!club) return false;
  const rights = await readFreshRecordSources(tx, {
    userId: actor, tenantId: input.tenantId, tenantKey: club.key,
  });
  return !!rights?.tenant.includes(PERMISSIONS.TEAMS_MANAGE) && !rights.denied.has(PERMISSIONS.TEAMS_MANAGE);
}

export async function changeStaff(input: StaffScope, actor: string, command: StaffCommand, transaction?: Prisma.TransactionClient) {
  const filter = scope(input);
  try {
    const apply = async (tx: Prisma.TransactionClient) => {
      // Organisation roster transactions own their live checks and their audit.
      // The direct staff editor must provide its own initiating membership.
      if (!transaction && !await currentStaffManager(tx, input, actor)) return 403;
      const season = await tx.teamSeason.findFirst({ where: filter.teamSeason, select: { id: true } });
      if (!season) return 404;
      const assignments = tx.teamStaffAssignment;
      const audit = async (entityId: string, personId: string, beforeJson?: unknown, afterJson?: unknown) => {
        if (transaction) return;
        await writeAuditRecord(tx, {
          tenantId: input.tenantId, actorUserId: actor, moduleKey: "teams",
          entityType: "TeamStaffAssignment", entityId,
          action: command.action === "remove" ? "DELETE" : command.action === "create" ? "CREATE" : "UPDATE",
          beforeJson, afterJson,
          metadataJson: { teamId: input.teamId, teamSeasonId: season.id, personId, source: "staff" },
        });
      };
      if (command.action === "create") {
        const person = await tx.person.findFirst({
          where: { ...filter.person, id: command.personId }, select: { id: true, userId: true },
        });
        if (!person) return 404;
        const { role, readDocuments, recordAttendance } = command;
        if (person.userId === actor && (readDocuments || recordAttendance)) return 403;
        const created = await assignments.create({
          data: { role, readDocuments, recordAttendance, updatedBy: actor, teamSeasonId: season.id, personId: person.id },
        });
        await audit(created.id, person.id, undefined, { role, readDocuments, recordAttendance, revision: created.revision });
        return 200;
      }
      const where = { ...filter, id: command.id, revision: command.revision };
      const old = await assignments.findFirst({
        where, select: { person: { select: { userId: true } }, personId: true, role: true, revision: true,
          readDocuments: true, recordAttendance: true },
      });
      if (!old) return 409;
      const { person, personId, ...before } = old;
      if (command.action === "remove") {
        const result = await assignments.deleteMany({ where });
        if (result.count !== 1) return 409;
        await audit(command.id, personId, before);
        return 200;
      }
      const { role, readDocuments, recordAttendance } = command;
      if (person.userId === actor && ((readDocuments && !old.readDocuments) ||
        (recordAttendance && !old.recordAttendance))) return 403;
      const result = await assignments.updateMany({
        where, data: { role, readDocuments, recordAttendance, updatedBy: actor, revision: { increment: 1 } },
      });
      if (result.count !== 1) return 409;
      await audit(command.id, personId, before, { role, readDocuments, recordAttendance, revision: old.revision + 1 });
      return 200;
    };
    return transaction ? await apply(transaction) : await prisma.$transaction(apply, { isolationLevel: "Serializable" });
  } catch (error) {
    if (transaction) throw error;
    if (["P2002", "P2034"].includes(String(code(error)))) return 409;
    throw error;
  }
}
