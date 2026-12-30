import "server-only";

import { revalidatePath } from "next/cache";
import { addPlayerToTeamSeason } from "@/lib/teams/roster-membership-service";
import { assignPlannedRosterPrimary, supportsRosterPrimary } from "@/lib/teams/roster-primary";
import { prisma } from "@/lib/db/prisma";
import { liveRosterActor, rosterActor } from "./roster-access";
import { isPlannedRosterStatus, proposalConflict, ROSTER_PUBLISH_BATCH, type PublishRosterDraftResult, type RosterDraft, type RosterProposal, type SaveRosterDraftResult } from "./roster-planning";
import { readRosterPlan } from "./roster-source";

type DraftScope = { tenantId: string; fromSeasonId: string; toSeasonId: string };

const isId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{1,120}$/.test(id);
const failed = { ok: false, message: "Entwurf nicht gespeichert. Bitte die Seite neu laden und die Vorschläge prüfen." } as const;
const changed = { ok: false, message: "Der Entwurf oder Kader wurde geändert. Bitte die Seite neu laden und den Stand prüfen." } as const;

function validScope(scope: DraftScope) {
  return scope && isId(scope.tenantId) && isId(scope.fromSeasonId) && isId(scope.toSeasonId) &&
    scope.fromSeasonId !== scope.toSeasonId;
}

function readProposals(data: unknown): RosterProposal[] | null {
  if (!Array.isArray(data) || data.length > 4000) return null;
  const seen = new Set<string>();
  const proposals: RosterProposal[] = [];
  for (const entry of data) {
    if (!entry || !isId(entry.personId) || !isId(entry.teamSeasonId) || seen.has(entry.personId)) return null;
    if (entry.secondaryTeamSeasonId !== undefined &&
      (!isId(entry.secondaryTeamSeasonId) || entry.secondaryTeamSeasonId === entry.teamSeasonId)) return null;
    if (entry.status !== undefined && !isPlannedRosterStatus(entry.status)) return null;
    seen.add(entry.personId);
    proposals.push({ personId: entry.personId, teamSeasonId: entry.teamSeasonId,
      ...(entry.secondaryTeamSeasonId ? { secondaryTeamSeasonId: entry.secondaryTeamSeasonId } : {}),
      ...(entry.status && entry.status !== "ACTIVE" ? { status: entry.status } : {}) });
  }
  return proposals;
}

function draftKey(scope: DraftScope, ownerId: string) {
  return {
    tenantId: scope.tenantId, ownerId, fromSeasonId: scope.fromSeasonId, toSeasonId: scope.toSeasonId,
  };
}

function errorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : null;
}

export async function loadRosterDraft(scope: DraftScope): Promise<RosterDraft | null> {
  if (!validScope(scope)) return null;
  const ownerId = await rosterActor(scope.tenantId, true);
  if (!ownerId) return null;
  try {
    const draft = await prisma.rosterPlanDraft.findUnique({
      where: { tenantId_ownerId_fromSeasonId_toSeasonId: draftKey(scope, ownerId) },
      select: { revision: true, proposals: true },
    });
    if (await rosterActor(scope.tenantId, true) !== ownerId) return null;
    if (!draft) return { revision: 0, proposals: [] };
    const proposals = readProposals(draft.proposals);
    return proposals ? { revision: draft.revision, proposals } : null;
  } catch (error) {
    // Acceptance can still display the comparison while its schema is awaiting this migration.
    if (errorCode(error) === "P2021") return null;
    throw error;
  }
}

export async function saveRosterDraft(
  scope: DraftScope, revision: number, input: RosterProposal[],
): Promise<SaveRosterDraftResult> {
  "use server";
  if (!validScope(scope) || !Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647) return failed;
  const proposals = readProposals(input);
  if (!proposals) return failed;
  const ownerId = await rosterActor(scope.tenantId, true);
  if (!ownerId) return failed;
  const key = draftKey(scope, ownerId);
  try {
    return await prisma.$transaction(async tx => {
      if (await liveRosterActor(tx, scope.tenantId, ownerId, true) !== ownerId) return failed;
      const plan = await readRosterPlan(tx, scope.tenantId, scope.fromSeasonId, scope.toSeasonId,
        proposals.map(proposal => proposal.personId));
      if (plan.current?.id !== scope.fromSeasonId || plan.upcoming?.id !== scope.toSeasonId || plan.tooLarge) return changed;

      const people = new Map(plan.rows.map(row => [row.id, row]));
      const teams = new Map(plan.upcomingTeams.map(team => [team.id, team]));
      for (const proposal of proposals) {
        const person = people.get(proposal.personId);
        const team = teams.get(proposal.teamSeasonId);
        const additional = proposal.secondaryTeamSeasonId ? teams.get(proposal.secondaryTeamSeasonId) : undefined;
        if (!person?.current.length || !team || proposalConflict(person, team) ||
          (proposal.secondaryTeamSeasonId && (!additional || proposalConflict(person, additional)))) return changed;
      }

      if (await liveRosterActor(tx, scope.tenantId, ownerId, true) !== ownerId) return failed;
      if (revision === 0) {
        await tx.rosterPlanDraft.create({ data: { ...key, proposals } });
      } else {
        const update = await tx.rosterPlanDraft.updateMany({
          where: { ...key, revision },
          data: { proposals, revision: { increment: 1 } },
        });
        if (update.count !== 1) return changed;
      }
      return { ok: true, revision: revision + 1 };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    return ["P2002", "P2034"].includes(String(errorCode(error))) ? changed : failed;
  }
}

/** Publish a reviewed subset of the owner's saved draft into the upcoming
 * internal squad. This is not a public website publication or a season switch. */
export async function publishRosterDraft(
  scope: DraftScope, revision: number, input: RosterProposal[], confirmed: boolean,
): Promise<PublishRosterDraftResult> {
  "use server";
  const denied = { ok: false, message: "Kader nicht übernommen. Bitte den Entwurf und die Berechtigungen neu prüfen." } as const;
  if (!validScope(scope) || !Number.isSafeInteger(revision) || revision < 1 || revision >= 2147483647 || confirmed !== true) return denied;
  const requested = readProposals(input);
  if (!requested?.length || requested.length > ROSTER_PUBLISH_BATCH) return denied;
  const ownerId = await rosterActor(scope.tenantId, true);
  if (!ownerId) return denied;
  const key = draftKey(scope, ownerId);
  try {
    const result = await prisma.$transaction(async tx => {
      if (await liveRosterActor(tx, scope.tenantId, ownerId, true) !== ownerId) return null;
      const saved = await tx.rosterPlanDraft.findUnique({
        where: { tenantId_ownerId_fromSeasonId_toSeasonId: key }, select: { revision: true, proposals: true },
      });
      const proposals = readProposals(saved?.proposals);
      if (saved?.revision !== revision || !proposals) return null;
      const savedByPerson = new Map(proposals.map(p => [p.personId, p]));
      if (requested.some(p => {
        const savedProposal = savedByPerson.get(p.personId);
        return !savedProposal || savedProposal.teamSeasonId !== p.teamSeasonId ||
          savedProposal.secondaryTeamSeasonId !== p.secondaryTeamSeasonId || savedProposal.status !== p.status;
      })) return null;
      const plan = await readRosterPlan(tx, scope.tenantId, scope.fromSeasonId, scope.toSeasonId, requested.map(p => p.personId));
      if (plan.tooLarge || plan.current?.id !== scope.fromSeasonId || !plan.current.active ||
          plan.upcoming?.id !== scope.toSeasonId || plan.upcoming.active ||
          plan.upcoming.start <= plan.current.start || !await supportsRosterPrimary(tx)) return null;
      const people = new Map(plan.rows.map(row => [row.id, row]));
      const teams = new Map(plan.upcomingTeams.map(team => [team.id, team]));
      for (const proposal of requested) {
        const person = people.get(proposal.personId), team = teams.get(proposal.teamSeasonId);
        const additional = proposal.secondaryTeamSeasonId ? teams.get(proposal.secondaryTeamSeasonId) : undefined;
        if (!person || !team?.teamId || proposalConflict(person, team) ||
          (proposal.secondaryTeamSeasonId && (!additional?.teamId || proposalConflict(person, additional)))) return null;
      }
      if (await liveRosterActor(tx, scope.tenantId, ownerId, true) !== ownerId) return null;
      // Claim the exact revision before making any roster mutation. A failed
      // assignment, marker or audit rolls back the draft CAS as well.
      const publishedIds = new Set(requested.map(p => p.personId));
      const update = await tx.rosterPlanDraft.updateMany({
        where: { ...key, revision },
        data: { proposals: proposals.filter(p => !publishedIds.has(p.personId)), revision: { increment: 1 } },
      });
      if (update.count !== 1) return null;
      const changedTeams = new Set<string>();
      for (const proposal of requested) {
        const team = teams.get(proposal.teamSeasonId)!;
        const result = await addPlayerToTeamSeason({
          tenantId: scope.tenantId, teamId: team.teamId!, teamSeasonId: team.id,
          personId: proposal.personId, isWebsiteVisible: false,
          ...(proposal.status ? { status: proposal.status } : {}),
        }, tx);
        if (!result.ok || result.outcome !== "CREATED") throw new Error("Roster changed");
        await assignPlannedRosterPrimary(tx, {
          tenantId: scope.tenantId, fromSeasonId: scope.fromSeasonId, seasonId: scope.toSeasonId,
          teamSeasonId: team.id, personId: proposal.personId,
          ...(proposal.status ? { status: proposal.status } : {}),
        });
        await tx.auditLog.create({ data: {
          tenantId: scope.tenantId, actorUserId: ownerId, moduleKey: "teams",
          action: "CREATE",
          entityType: "PlayerSquadMember", entityId: result.squadMember.id,
          metadataJson: { source: "roster-plan-publish", fromSeasonId: scope.fromSeasonId,
            seasonId: scope.toSeasonId, teamSeasonId: team.id, personId: proposal.personId, placement: "primary", playerStatus: proposal.status ?? "ACTIVE" },
        } });
        changedTeams.add(team.teamId!);
        if (proposal.secondaryTeamSeasonId) {
          const additional = teams.get(proposal.secondaryTeamSeasonId)!;
          const membership = await addPlayerToTeamSeason({
            tenantId: scope.tenantId, teamId: additional.teamId!, teamSeasonId: additional.id,
            personId: proposal.personId, isWebsiteVisible: false,
            ...(proposal.status ? { status: proposal.status } : {}),
          }, tx);
          if (!membership.ok || membership.outcome !== "CREATED") throw new Error("Additional roster changed");
          await tx.auditLog.create({ data: {
            tenantId: scope.tenantId, actorUserId: ownerId, moduleKey: "teams",
            action: "CREATE", entityType: "PlayerSquadMember", entityId: membership.squadMember.id,
            metadataJson: { source: "roster-plan-publish", fromSeasonId: scope.fromSeasonId,
              seasonId: scope.toSeasonId, teamSeasonId: additional.id, personId: proposal.personId, placement: "secondary", playerStatus: proposal.status ?? "ACTIVE" },
          } });
          changedTeams.add(additional.teamId!);
        }
      }
      return [...changedTeams];
    }, { isolationLevel: "Serializable", timeout: 15000 });
    if (!result) return denied;
    // Commit is complete; an invalidation error must not imply rollback.
    try {
      revalidatePath("/dashboard/org-units");
      revalidatePath("/dashboard/teams");
      for (const id of result) revalidatePath("/dashboard/teams/" + id, "layout");
    } catch { /* subsequent navigation reads the committed roster */ }
    return { ok: true, revision: revision + 1, published: requested };
  } catch {
    return denied;
  }
}
