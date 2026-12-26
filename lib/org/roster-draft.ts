import "server-only";

import { prisma } from "@/lib/db/prisma";
import { liveRosterActor, rosterActor } from "./roster-access";
import { proposalConflict, type RosterDraft, type RosterProposal, type SaveRosterDraftResult } from "./roster-planning";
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
    seen.add(entry.personId);
    proposals.push({ personId: entry.personId, teamSeasonId: entry.teamSeasonId });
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
        if (!person?.current.length || !team || proposalConflict(person, team)) return changed;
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
