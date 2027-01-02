import { buildDomainOperationalAttentionId } from "@/lib/domain-attention/source-identity";
import type { readHomeMatchReadiness } from "./home-readiness";

type Snapshot = Awaited<ReturnType<typeof readHomeMatchReadiness>>;
type Match = Snapshot["matches"][number];
type Issue = "pitch-allocation" | "trainer-assignment";
type Link = {
  tenantId: string;
  teamSeasonId: string;
  eventId: string;
  issue: Issue;
  taskId: string;
  open: boolean;
  // Only a server-projected pair proves the deadline still follows the fixture.
  // Legacy links and manually edited dates are left alone.
  dueAt?: Date | null;
  lastPlannedDueAt?: Date | null;
};

/** Only derive suggestions from already visible evidence. A text-only
 * pitch needs human review, never an automatic task transition. */
export function assignmentReview(match: Match, issue: Issue) {
  const state = issue === "pitch-allocation" ? match.pitch : match.coaching;
  if (state !== "MISSING" && state !== "REVIEW") return null;
  return { proposedOwnerRole: ownerRole(issue), proposedDueAt: match.kickoff ? deadline(match.kickoff) : null };
}
function ownerRole(issue: Issue) {
  return issue === "pitch-allocation" ? "MATCH_OPERATIONS" as const : "TEAM_COORDINATION" as const;
}
function deadline(kickoff: string) {
  return new Date(Date.parse(kickoff) - 86_400_000).toISOString();
}

/** Pure change plan for server-projected source links. No mutation rights.
 * The writer must recheck authority, owner and the current source in one
 * transaction with a unique tenant/event/issue link before applying a plan.
 * Absence from the current window, denied evidence and an unconfirmed time
 * can never close an existing task. Assignment does not prove attendance. */
export function planHomeMatchAttention(snapshot: Snapshot, links: readonly Link[], now: Date) {
  if (!(now instanceof Date) || !Number.isFinite(+now)) throw new Error("Prüfzeitpunkt prüfen.");
  const { tenantId, teamSeasonId } = snapshot;
  const bySource = new Map<string, Link>();
  const usedTasks = new Set<string>();
  const key = (eventId: string, issue: Issue) => JSON.stringify([tenantId, eventId, issue]);
  const sources = new Map<string, string>();
  function identity(eventId: string, issue: Issue) {
    const id = buildDomainOperationalAttentionId({
      domainKey: "spielbetrieb", attentionKind: issue,
      contextEntityType: "event", contextEntityId: eventId,
    });
    const prior = sources.get(id);
    if (prior !== undefined && prior !== eventId) throw new Error("Spielzuordnung prüfen.");
    sources.set(id, eventId);
    return id;
  }
  for (const link of links) {
    const id = key(link.eventId, link.issue);
    if (link.tenantId !== tenantId || link.teamSeasonId !== teamSeasonId ||
        !link.taskId || usedTasks.has(link.taskId) || bySource.has(id)) {
      throw new Error("Aufgabenverknüpfungen prüfen.");
    }
    identity(link.eventId, link.issue);
    bySource.set(id, link);
    usedTasks.add(link.taskId);
  }
  const changes = [];
  const seenEvents = new Set<string>();
  for (const match of snapshot.matches) {
    if (!match.eventId.trim() || seenEvents.has(match.eventId)) throw new Error("Spielzuordnung prüfen.");
    seenEvents.add(match.eventId);
    if (!match.kickoff || !Number.isFinite(Date.parse(match.kickoff))) continue;
    const started = Date.parse(match.kickoff) <= +now;
    for (const issue of ["pitch-allocation","trainer-assignment"] as const) {
      const state = issue === "pitch-allocation" ? match.pitch : match.coaching;
      const resolved = state === "ALLOCATED" || state === "ASSIGNED_UNCONFIRMED";
      // Keep the panel and plan aligned at kickoff. A late source update
      // can still resolve a task, but a missing assignment never closes it.
      if (!resolved && (started || state !== "MISSING")) continue;
      const link = bySource.get(key(match.eventId, issue));
      const proposedDueAt = deadline(match.kickoff);
      if (!resolved && link?.open) {
        const { dueAt, lastPlannedDueAt } = link;
        if (!(dueAt instanceof Date) || !(lastPlannedDueAt instanceof Date) ||
            !Number.isFinite(+dueAt) || +dueAt !== +lastPlannedDueAt ||
            +dueAt === Date.parse(proposedDueAt)) continue;
        // The writer must compare both timestamps again before changing only
        // the deadline. No reassignment, reopening or duplicate source link.
        changes.push({
          tenantId, teamSeasonId, eventId: match.eventId, issue,
          attentionId: identity(match.eventId, issue), taskId: link.taskId,
          action: "RESCHEDULE", expectedDueAt: dueAt.toISOString(), proposedDueAt,
        } as const);
        continue;
      }
      if (resolved && !link?.open) continue;
      const attentionId = identity(match.eventId, issue);
      changes.push({
        tenantId, teamSeasonId, eventId: match.eventId, issue, attentionId,
        taskId: link?.taskId ?? null,
        action: resolved ? "CLOSE" : link ? "REOPEN" : "CREATE",
        proposedOwnerRole: ownerRole(issue),
        proposedDueAt,
      } as const);
    }
  }
  return changes;
}
