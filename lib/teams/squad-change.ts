import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "./current-season";
import { evaluatePlayerBirthYearEligibility } from "./player-birth-year-eligibility";
import { rosterEligibilityErrorMessage } from "./roster-eligibility-presentation";
import { assignRosterPrimary, readRosterPrimaries, supportsRosterPrimary } from "./roster-primary";

const version = z.string().datetime();
const number = z.number().int().min(1).max(99).nullable();
const noteFields = { remarks: z.string().trim().max(500).optional(), showInMatchPlan: z.boolean().optional() };
const destination = { version, targetId: z.string().trim().min(1), shirtNumber: number };
export const squadChange = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("edit"), version, shirtNumber: number, ...noteFields,
    positionLabel: z.string().trim().max(80),
    status: z.enum(["ACTIVE", "ABSENT", "INJURED", "INACTIVE"]),
  }).strict(),
  z.object({ action: z.literal("transfer"), ...destination, ...noteFields }).strict(),
  z.object({ action: z.literal("copy"), ...destination }).strict(),
]);

export async function squadDestinations(tenantId: string, seasonId: string, endDate: Date, teamId: string) {
  const teams = await prisma.teamSeason.findMany({
    where: {
      team: { tenantId, isActive: true }, status: "ACTIVE",
      OR: [{ seasonId, teamId: { not: teamId } }, { season: { startDate: { gt: endDate } } }],
    },
    select: { id: true, seasonId: true, team: { select: { name: true } }, season: { select: { name: true } } },
    orderBy: [{ season: { startDate: "asc" } }, { team: { name: "asc" } }],
  });
  return teams.map(t => ({
    id: t.id, label: t.team.name + " · " + t.season.name, sameSeason: t.seasonId === seasonId,
  }));
}

type Scope = { tenantId: string; teamId: string; teamSeasonId: string; squadMemberId: string; actor: string };
const conflict = { status: 409, error: "Kader wurde geändert. Bitte neu laden." };

export async function changeSquad(
  scope: Scope, change: z.infer<typeof squadChange>, transaction?: Prisma.TransactionClient, reviewedPrimaryTransfer = false,
) {
  const { tenantId, teamId, teamSeasonId, squadMemberId, actor } = scope;
  const team = { tenantId, isActive: true };
  try {
    const apply = async (tx: Prisma.TransactionClient) => {
      const source = await tx.playerSquadMember.findFirst({
        where: {
          id: squadMemberId, teamSeasonId, status: { not: "ARCHIVED" },
          teamSeason: { teamId, team, status: "ACTIVE", ...currentTeamSeasonWhere() },
          person: { tenantId, isPlayer: true, isActive: true },
        },
        select: {
          personId: true, updatedAt: true, status: true, shirtNumber: true, positionLabel: true,
          person: { select: { dateOfBirth: true } },
          teamSeason: { select: { seasonId: true, season: { select: { endDate: true } } } },
        },
      });
      if (!source) return { status: 404, error: "Kein bearbeitbarer Kadereintrag." };
      if (source.updatedAt.toISOString() !== change.version) return conflict;
      const seasonScope = { tenantId, seasonId: source.teamSeason.seasonId };
      let movesPrimary = false;
      if (change.action === "transfer" && await supportsRosterPrimary(tx)) {
        const [primary] = await readRosterPrimaries(tx, seasonScope, [source.personId]);
        movesPrimary = primary?.teamSeasonId === teamSeasonId;
        if (movesPrimary && !reviewedPrimaryTransfer) {
          return { status: 409, error: "Hauptteam unter Vereinsorganisation → Struktur → Kader mit Vorschau wechseln." };
        }
      }
      if (reviewedPrimaryTransfer && !movesPrimary) return conflict;
      const targetId = change.action === "edit" ? teamSeasonId : change.targetId;
      const { shirtNumber } = change;
      if (change.action !== "edit") {
        if (source.status === "INACTIVE") return { status: 400, error: "Spieler zuerst aktivieren." };
        const target = await tx.teamSeason.findFirst({
          where: {
            id: targetId, status: "ACTIVE", team,
            ...(change.action === "transfer"
              ? { seasonId: source.teamSeason.seasonId, teamId: { not: teamId } }
              : { season: { startDate: { gt: source.teamSeason.season.endDate } } }),
          },
          select: { team: { select: { ageGroup: true } }, season: { select: { startDate: true } } },
        });
        if (!target) return { status: 404, error: "Zielkader nicht verfügbar." };
        const check = evaluatePlayerBirthYearEligibility({
          categoryCode: target.team.ageGroup, seasonStartDate: target.season.startDate,
          birthDate: source.person.dateOfBirth,
        });
        if (!check.ok) return { status: 400, error: rosterEligibilityErrorMessage(check) };
        const exists = await tx.playerSquadMember.findUnique({
          where: { teamSeasonId_personId: { teamSeasonId: targetId, personId: source.personId } },
          select: { id: true },
        });
        if (exists) return { status: 409, error: "Spieler ist im Zielkader bereits erfasst." };
      }
      if (shirtNumber !== null && (change.action !== "edit" || shirtNumber !== source.shirtNumber || source.status === "INACTIVE")) {
        const taken = await tx.playerSquadMember.findFirst({
          where: { teamSeasonId: targetId, shirtNumber, id: { not: squadMemberId }, status: { notIn: ["ARCHIVED", "INACTIVE"] } },
          select: { id: true },
        });
        if (taken) return { status: 409, error: "Diese Rückennummer ist bereits vergeben." };
      }
      const data = {
        shirtNumber,
        positionLabel: change.action === "edit" ? change.positionLabel || null : source.positionLabel,
        status: change.action === "edit" ? change.status : source.status,
      };
      if (change.action === "edit") {
        await tx.playerSquadMember.update({ where: { id: squadMemberId }, data: {
          ...data, ...(change.remarks !== undefined ? { remarks: change.remarks || null, showInMatchPlan: !!change.remarks && change.showInMatchPlan === true } : {}),
        } });
      } else {
        await tx.playerSquadMember.create({
          data: {
            ...data, teamSeasonId: targetId, personId: source.personId, isWebsiteVisible: false,
            showInMatchPlan: change.action === "transfer" && !!change.remarks && change.showInMatchPlan === true,
            remarks: change.action === "transfer" ? change.remarks || null : null,
          },
        });
        if (change.action === "transfer") {
          await tx.playerSquadMember.update({
            where: { id: squadMemberId }, data: { status: "ARCHIVED", isWebsiteVisible: false, showInMatchPlan: false },
          });
          if (movesPrimary) await assignRosterPrimary(tx, { ...seasonScope, teamSeasonId: targetId, personId: source.personId });
        }
      }
      await tx.auditLog.create({ data: {
        actorUserId: actor, tenantId, moduleKey: "teams", entityType: "PlayerSquadMember",
        entityId: squadMemberId, action: change.action.toUpperCase(),
        metadataJson: { teamSeasonId, targetId, personId: source.personId, ...(movesPrimary ? { primaryTeamMoved: true } : {}) },
      } });
      return { status: 200 };
    };
    return transaction ? await apply(transaction) : await prisma.$transaction(apply, { isolationLevel: "Serializable" });
  } catch (error) {
    if (transaction) throw error;
    if (error instanceof Error && "code" in error && ["P2034", "P2002", "P2025"].includes(String(error.code))) return conflict;
    throw error;
  }
}
