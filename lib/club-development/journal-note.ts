const statuses = new Map(Object.entries({
  OPEN: "Offen", IN_PROGRESS: "In Arbeit", WAITING: "Wartend", DONE: "Erledigt",
  ACTIVE: "Aktiv", DRAFT: "Entwurf", PAUSED: "Pausiert", COMPLETED: "Abgeschlossen", CANCELLED: "Abgebrochen",
  Aktiv: "Aktiv", Entwurf: "Entwurf", Abgeschlossen: "Abgeschlossen", Pausiert: "Pausiert",
}));
const labels = new Map(Object.entries({
  title: "Titel", description: "Beschreibung", responsiblePersonId: "Verantwortlich",
  priority: "Priorität", startsAt: "Beginn", endsAt: "Ende", dueAt: "Termin", rank: "Reihenfolge",
  TaskAssignee: "Zuständigkeit", TaskFollower: "Beobachter", TaskAccessGrant: "Zugriff",
  TaskComment: "Kommentar", TaskCommentMention: "Erwähnung", TargetMetric: "Kennzahl",
  TargetDataPoint: "Messwert", ClubStrategyFocusTarget: "Zielverknüpfung", GoalTaskRank: "Reihenfolge",
  InitiativeTargetLink: "Vorhaben", ClubStrategyOrgUnitAssignment: "Organisationseinheit",
  TaskDocumentReference: "Dokument", TargetDocumentReference: "Dokument", ClubStrategyDocumentReference: "Dokument",
}));

type Detail = { status?: string; source?: string; fields?: string[]; reason?: string; position?: number };

export function journalNote(action: string, previous: unknown, next: unknown) {
  const a = previous as Detail | null;
  const b = next as Detail | null;
  const parts: string[] = [];
  const from = statuses.get(a?.status ?? "");
  const to = statuses.get(b?.status ?? "");
  if (from && to && from !== to) parts.push(from + " → " + to);
  if (action === "REOPENED" && typeof b?.reason === "string") parts.push(b.reason);
  if (action === "BACKLOG_CHANGED" && (a?.position || b?.position))
    parts.push(b?.position ? "In den Backlog verschoben" : "Aus dem Backlog geholt");
  if (action === "ORDER_CHANGED" && Number.isInteger(a?.position) && Number.isInteger(b?.position))
    parts.push(`Position ${a?.position} → ${b?.position}`);
  const source = labels.get(b?.source ?? "");
  if (source) parts.push(source);
  if (action === "UPDATE" && Array.isArray(b?.fields)) {
    for (const key of b.fields) {
      const label = labels.get(key);
      if (label) parts.push(label);
    }
  }
  return [...new Set(parts)].join(" · ");
}
