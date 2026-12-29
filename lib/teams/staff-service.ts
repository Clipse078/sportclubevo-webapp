import type { Prisma } from "@prisma/client";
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

export async function changeStaff(input: Required<Scope>, actor: string, command: StaffCommand, transaction?: Prisma.TransactionClient) {
  const filter = scope(input);
  try {
    const apply = async (tx: Prisma.TransactionClient) => {
      const season = await tx.teamSeason.findFirst({ where: filter.teamSeason, select: { id: true } });
      if (!season) return 404;
      const assignments = tx.teamStaffAssignment;
      if (command.action === "remove") {
        const result = await assignments.deleteMany({ where: { ...filter, id: command.id, revision: command.revision } });
        return result.count === 1 ? 200 : 409;
      }
      const { role, readDocuments, recordAttendance } = command;
      const data = { role, readDocuments, recordAttendance, updatedBy: actor };
      if (command.action === "create") {
        const person = await tx.person.findFirst({
          where: { ...filter.person, id: command.personId }, select: { id: true, userId: true },
        });
        if (!person) return 404;
        if (person.userId === actor && (readDocuments || recordAttendance)) return 403;
        await assignments.create({ data: { ...data, teamSeasonId: season.id, personId: person.id } });
        return 200;
      }
      const where = { ...filter, id: command.id, revision: command.revision };
      const old = await assignments.findFirst({
        where, select: { person: { select: { userId: true } }, readDocuments: true, recordAttendance: true },
      });
      if (!old) return 409;
      if (old.person.userId === actor && ((readDocuments && !old.readDocuments) ||
        (recordAttendance && !old.recordAttendance))) return 403;
      const result = await assignments.updateMany({ where, data: { ...data, revision: { increment: 1 } } });
      return result.count === 1 ? 200 : 409;
    };
    return transaction ? await apply(transaction) : await prisma.$transaction(apply, { isolationLevel: "Serializable" });
  } catch (error) {
    if (transaction) throw error;
    if (["P2002", "P2034"].includes(String(code(error)))) return 409;
    throw error;
  }
}
