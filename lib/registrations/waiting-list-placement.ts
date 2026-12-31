import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import { addPlayerToTeamSeason } from "@/lib/teams/roster-membership-service";
import { evaluatePlayerBirthYearEligibility } from "@/lib/teams/player-birth-year-eligibility";
import { rosterEligibilityErrorMessage } from "@/lib/teams/roster-eligibility-presentation";
import { readPrimaryTeamMembershipPlacement } from "@/lib/people/team-placement-membership-default";
import { membershipDayForTenant } from "@/lib/people/membership-validation";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { invalidatePersonalDashboardReadModelsForPerson } from "@/lib/dashboard/read-model/invalidate";
import { notifyPersonalDashboardForTeamSeason } from "@/lib/dashboard/read-model/invalidate-audience";
import { getWaitingListEntryForTenant } from "./waiting-list-queries";
import type { AdmissionReview } from "./waiting-list-placement-types";

export class AdmissionError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}
type Command = { action: "preview" | "place"; teamSeasonId: string | null; revision?: string };
const stale = () => new AdmissionError(409, "Aufnahme wurde geändert. Bitte erneut prüfen.");

export async function reviewWaitingListAdmission(
  tenantSlug: string, entryId: string, scope: OwnAccountMembershipScope, command: Command,
) {
  const { tenantId, userId, membershipId } = scope;
  try {
    const result = await prisma.$transaction(async tx => {
      const [club] = await tx.$queryRaw<{ key: string; timezone: string | null }[]>`
        SELECT c.key, c.timezone FROM "TenantMembership" m
        JOIN "User" u ON u.id = m."userId" AND u."isActive"
        JOIN "Tenant" c ON c.id = m."tenantId" AND c.status = 'ACTIVE'
        WHERE m.id = ${membershipId} AND m."isActive"
          AND m."tenantId" = ${tenantId} AND m."userId" = ${userId}
        FOR SHARE`;
      if (!club || club.key !== tenantSlug) throw new AdmissionError(403, "Kein Zugriff.");
      const rights = await readFreshRecordSources(tx, { tenantId, tenantKey: club.key, userId });
      const can = (key: PermissionKey) => Boolean(rights?.tenant.includes(key) && !rights.denied.has(key));
      if (!can(PERMISSIONS.REGISTRATIONS_EDIT)) throw new AdmissionError(403, "Keine Berechtigung für die Aufnahme.");

      const entry = await tx.waitingListEntry.findFirst({
        where: { id: entryId, tenantId, registration: { tenantId } },
        select: { id: true, status: true, updatedAt: true, personId: true, registrationId: true,
          scopeType: true, teamSeasonId: true, orgUnitId: true, targetGroupId: true,
          registration: { select: { type: true, status: true, personId: true, updatedAt: true } } },
      });
      if (!entry) throw new AdmissionError(404, "Wartelisten-Eintrag nicht gefunden.");
      if (!["WAITING", "CONTACTED", "OFFERED"].includes(entry.status) || entry.registration.status !== "WAITING") throw stale();
      if (entry.personId && entry.registration.personId && entry.personId !== entry.registration.personId) {
        throw new AdmissionError(409, "Personenzuordnung widersprüchlich. Bitte zuerst korrigieren.");
      }
      if (entry.scopeType === "TARGET_GROUP" && (!entry.targetGroupId || !await tx.targetGroup.findFirst({
        where: { id: entry.targetGroupId, status: "ACTIVE", OR: [{ tenantId }, { tenantId: null }] }, select: { id: true },
      }))) throw new AdmissionError(409, "Aktive Zielgruppe nicht gefunden.");
      const personId = entry.personId ?? entry.registration.personId;
      if (!personId) throw new AdmissionError(400, "Kein Person-Datensatz verknüpft.");
      const person = await tx.person.findFirst({ where: { id: personId, tenantId, isActive: true },
        select: { id: true, firstName: true, lastName: true, displayName: true, dateOfBirth: true, isPlayer: true, updatedAt: true } });
      if (!person) throw new AdmissionError(400, "Aktive Person nicht gefunden.");
      const player = ["PROBETRAINING", "SPIELERANMELDUNG"].includes(entry.registration.type);
      let destination: AdmissionReview["destination"] = null;
      let category: AdmissionReview["category"] = null;
      let tariffLinks: number | null = null;
      let birthYear: number | null = null;
      let allowedBirthYears: number[] = [];
      let targetRevision: unknown = null;
      if (player) {
        if (!can(PERMISSIONS.TEAMS_MANAGE)) throw new AdmissionError(403, "Keine Berechtigung für Kaderänderungen.");
        if (!person.isPlayer) throw new AdmissionError(400, "Diese Person ist kein aktiver Spieler.");
        const targetId = command.teamSeasonId ?? (entry.scopeType === "TEAM_SEASON" ? entry.teamSeasonId : null);
        if (!targetId) throw new AdmissionError(400, "Bitte eine aktive Team-Saison wählen.");
        if (entry.scopeType === "TEAM_SEASON" && entry.teamSeasonId !== targetId) throw new AdmissionError(409, "Zielteam entspricht nicht der Warteliste.");
        const team = await tx.teamSeason.findFirst({
          where: { id: targetId, status: "ACTIVE", season: { isActive: true },
            team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } },
          select: { id: true, teamId: true, updatedAt: true, displayName: true,
            team: { select: { name: true, ageGroup: true, updatedAt: true } },
            season: { select: { id: true, name: true, startDate: true } } },
        });
        if (!team) throw new AdmissionError(400, "Aktive Team-Saison nicht gefunden.");
        const eligibility = evaluatePlayerBirthYearEligibility({ categoryCode: team.team.ageGroup,
          seasonStartDate: team.season.startDate, birthDate: person.dateOfBirth });
        if (!eligibility.ok) throw new AdmissionError(400, rosterEligibilityErrorMessage({
          kind: eligibility.kind, allowedBirthYears: eligibility.allowedBirthYears, birthYear: eligibility.birthYear }));
        birthYear = eligibility.birthYear;
        allowedBirthYears = eligibility.allowedBirthYears;
        const existing = await tx.playerSquadMember.findUnique({
          where: { teamSeasonId_personId: { teamSeasonId: targetId, personId } }, select: { id: true },
        });
        if (existing) throw new AdmissionError(409, "Diese Person ist bereits Mitglied in diesem Team. Bestehenden Kadereintrag separat prüfen.");
        const placement = await readPrimaryTeamMembershipPlacement(tx, { tenantId, teamId: team.teamId, teamSeasonId: targetId });
        if (entry.scopeType === "ORG_UNIT" && (!placement || placement.placement.orgUnitId !== entry.orgUnitId)) {
          throw new AdmissionError(409, "Zielteam gehört nicht eindeutig zur Organisationseinheit der Warteliste.");
        }
        destination = { teamId: team.teamId, teamSeasonId: team.id, teamName: team.team.name,
          seasonName: team.season.name, orgUnitName: placement?.unit.name ?? null };
        if (placement && can(PERMISSIONS.PEOPLE_VIEW)) {
          const override = placement.placement.membershipCategoryOverrideId;
          const inherited = placement.unit.defaultMembershipCategory;
          const categoryId = override ?? (inherited?.archivedAt === null ? inherited.id : null);
          const active = categoryId ? await tx.membershipCategory.findFirst({
            where: { id: categoryId, tenantId, archivedAt: null }, select: { id: true, name: true },
          }) : null;
          if (active) {
            category = { ...active, source: override ? "team" : "organisation" };
            if (can(PERMISSIONS.FINANCE_VIEW) && can(PERMISSIONS.PEOPLE_FINANCE_VIEW)) {
              const today = new Date(membershipDayForTenant(new Date(), club.timezone) + "T00:00:00.000Z");
              tariffLinks = await tx.membershipTariffLink.count({ where: { tenantId, categoryId: active.id,
                startsOn: { lte: today }, OR: [{ endsOn: null }, { endsOn: { gte: today } }] } });
            }
          }
        }
        targetRevision = { team, placement };
      } else if (command.teamSeasonId !== null) {
        throw new AdmissionError(400, "Diese Anmeldung erzeugt keinen Kadereintrag.");
      }
      const guardianCount = can(PERMISSIONS.PEOPLE_VIEW) ? await tx.guardianRelationship.count({
        where: { tenantId, childPersonId: personId, guardianPerson: { tenantId, isActive: true },
          childPerson: { tenantId, isActive: true } },
      }) : null;
      const content = { entryId, personId, personName: person.displayName || person.firstName + " " + person.lastName,
        player, destination, birthYear, allowedBirthYears, guardianCount, category, tariffLinks };
      const revision = createHash("sha256").update(JSON.stringify({ entry, person, targetRevision, content, userId, membershipId })).digest("hex");
      const review: AdmissionReview = { ...content, revision };
      if (command.action === "preview") return { review, placed: false as const };
      if (command.revision !== revision) throw stale();
      let squadMemberId: string | null = null;
      if (destination) {
        const roster = await addPlayerToTeamSeason({ tenantId, teamId: destination.teamId, teamSeasonId: destination.teamSeasonId,
          personId, isWebsiteVisible: false }, tx);
        if (!roster.ok) throw new AdmissionError(409, roster.message);
        if (roster.outcome !== "CREATED") throw stale();
        squadMemberId = roster.squadMember.id;
      }
      await tx.waitingListEntry.update({ where: { id: entry.id, tenantId, status: entry.status, updatedAt: entry.updatedAt },
        data: { status: "PLACED", resolvedAt: new Date(), resolvedByUserId: userId, personId } });
      await tx.registration.update({ where: { id: entry.registrationId, tenantId, status: "WAITING", updatedAt: entry.registration.updatedAt },
        data: { status: "ACCEPTED", personId } });
      await writeAuditRecord(tx, { tenantId, actorUserId: userId, moduleKey: "registrations", entityType: "WaitingListEntry",
        entityId: entry.id, action: "WAITING_LIST_PLACED", beforeJson: { status: entry.status },
        afterJson: { status: "PLACED", personId, teamSeasonId: destination?.teamSeasonId ?? null,
          teamName: destination?.teamName ?? null, seasonName: destination?.seasonName ?? null, squadMemberId } });
      await writeAuditRecord(tx, { tenantId, actorUserId: userId, moduleKey: "registrations", entityType: "Registration",
        entityId: entry.registrationId, action: "STATUS_CHANGE", beforeJson: { status: "WAITING" },
        afterJson: { status: "ACCEPTED", waitingListEntryId: entry.id } });
      return { review, placed: true as const };
    }, { isolationLevel: "Serializable" });
    if (!result.placed) return { review: result.review };
    void invalidatePersonalDashboardReadModelsForPerson({ tenantId, personId: result.review.personId });
    if (result.review.destination) void notifyPersonalDashboardForTeamSeason(tenantId, result.review.destination.teamSeasonId);
    return { entry: await getWaitingListEntryForTenant(tenantSlug, entryId), placement: result.review.destination };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2025", "P2034"].includes(error.code)) throw stale();
    throw error;
  }
}
