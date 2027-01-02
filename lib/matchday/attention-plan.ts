import { buildDomainOperationalAttentionId } from "@/lib/domain-attention/source-identity";
import type { readHomeMatchReadiness } from "./home-readiness";

type Snapshot = Awaited<ReturnType<typeof readHomeMatchReadiness>>;
type Issue = "pitch-allocation" | "trainer-assignment";
type Link = {
  tenantId: string;
  teamSeasonId: string;
  eventId: string;
  issue: Issue;
  taskId: string;
  open: boolean;
};

/** Pure change plan for server-projected source links. No mutation rights.
 * The writer must recheck authority, owner and the current source in one
 * transaction with a unique tenant/event/issue link before applying a plan.
 * Absence from the current window, denied evidence and an unconfirmed time
 * can never close an existing task. Assignment does not prove attendance. */
export function planHomeMatchAttention(snapshot: Snapshot, links: readonly Link[]) {
  const { tenantId, teamSeasonId } = snapshot;
  const bySource = new Map<string, Link>();
  const usedTasks = new Set<string>();
  const key = (eventId: string, issue: Issue) => JSON.stringify([tenantId, eventId, issue]);
  for (const link of links) {
    const id = key(link.eventId, link.issue);
    if (link.tenantId !== tenantId || link.teamSeasonId !== teamSeasonId ||
        !link.taskId || usedTasks.has(link.taskId) || bySource.has(id)) {
      throw new Error("Aufgabenverknüpfungen prüfen.");
    }
    bySource.set(id, link);
    usedTasks.add(link.taskId);
  }
  const changes = [];
  for (const match of snapshot.matches) {
    if (!match.kickoff) continue;
    for (const issue of ["pitch-allocation","trainer-assignment"] as const) {
      const state = issue === "pitch-allocation" ? match.pitch : match.coaching;
      const resolved = state === "ALLOCATED" || state === "ASSIGNED_UNCONFIRMED";
      if (!resolved && state !== "MISSING") continue;
      const link = bySource.get(key(match.eventId, issue));
      if (resolved ? !link?.open : link?.open) continue;
      changes.push({
        tenantId, teamSeasonId, eventId: match.eventId, issue,
        attentionId: buildDomainOperationalAttentionId({
          domainKey: "spielbetrieb", attentionKind: issue,
          contextEntityType: "event", contextEntityId: match.eventId,
        }),
        taskId: link?.taskId ?? null,
        action: resolved ? "CLOSE" : link ? "REOPEN" : "CREATE",
        proposedOwnerRole: issue === "pitch-allocation" ? "MATCH_OPERATIONS" : "TEAM_COORDINATION",
        proposedDueAt: new Date(Date.parse(match.kickoff) - 86_400_000).toISOString(),
      } as const);
    }
  }
  return changes;
}
