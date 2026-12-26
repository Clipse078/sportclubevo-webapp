import { PERMISSIONS as P, type PermissionKey } from "./permissions";
import { compareMembershipAccess, type SystemAccessRole } from "./access-review";

export const systemLabels = {
  SCE_SUPERADMIN: "SCE Superadmin", TENANT_ADMIN: "Tenant Admin", USER: "User",
} as const;

// Explicit pairs only. Never derive edit, send, delete or publish from a prefix.
export const features = [
  { name: "Teams", read: P.TEAMS_VIEW, manage: P.TEAMS_MANAGE },
  { name: "Trainings", read: P.TRAININGS_VIEW, manage: P.TRAININGS_MANAGE },
  { name: "Veranstaltungen", read: P.EVENTS_VIEW, manage: P.EVENTS_MANAGE },
  { name: "Aufgaben", read: P.TASKS_VIEW, manage: P.TASKS_MANAGE },
  { name: "Sitzungen", read: P.MEETINGS_VIEW, manage: P.MEETINGS_MANAGE },
  { name: "Ziele", read: P.TARGETS_VIEW, manage: P.TARGETS_MANAGE },
] as const;

export const protectedRights = [
  [P.TASKS_CREATE, "Aufgaben erstellen"], [P.TASKS_ASSIGN, "Aufgaben zuweisen"],
  [P.TASKS_VIEW_ALL, "Alle Aufgaben lesen"], [P.TASKS_DELETE, "Aufgaben löschen"],
  [P.MEETINGS_DELETE, "Sitzungen löschen"], [P.TARGETS_DELETE, "Ziele löschen"],
  [P.EVENTS_IMPORT, "Veranstaltungen importieren"],
  [P.EVENTS_DELETE, "Veranstaltungen löschen"],
  [P.EVENTS_PUBLISH_INFOBOARD, "Am Infoboard veröffentlichen"],
  [P.TEAMS_DELETE, "Teams löschen"], [P.TRAININGS_DELETE, "Trainings löschen"],
  [P.EVENTS_PUBLISH_WEBSITE, "Veranstaltungen veröffentlichen"],
  [P.COMMUNICATION_TEAM_SEND, "Teamnachrichten versenden"],
  [P.COMMUNICATION_CLUB_SEND, "Vereinsnachrichten versenden"],
  [P.COMMUNICATION_INBOX_REPLY, "Nachrichten beantworten"],
  [P.COMMUNICATION_ZIELGRUPPEN_MANAGE, "Zielgruppen verwalten"],
  [P.PEOPLE_HEALTH_VIEW, "Gesundheitsdaten lesen"],
  [P.PEOPLE_PRIVATE_DOCUMENTS_VIEW, "Private Personendokumente lesen"],
  [P.FINANCE_COMMITMENT_APPROVE, "Verpflichtungen genehmigen"],
  [P.FINANCE_APPROVE, "Finanzfreigaben erteilen"],
  [P.FINANCE_REPORTING_PUBLISH, "Finanzberichte veröffentlichen"],
  [P.USERS_MANAGE_MEMBERSHIPS, "Mitgliedschaften verwalten"],
  [P.ROLES_ASSIGN, "Rollen zuweisen"], [P.ROLES_MANAGE, "Rollen verwalten"],
] as const;

export const editableKeys: PermissionKey[] = features.flatMap(f => [f.read, f.manage]);
export type Review = {
  userId: string;
  tenantId: string;
  revision: string;
  role: SystemAccessRole;
  current: PermissionKey[];
  editable: PermissionKey[];
  individual: PermissionKey[];
  separate: PermissionKey[];
  scopedAssignments: number;
  history: {
    time: string;
    byMe: boolean;
    added: PermissionKey[];
    removed: PermissionKey[];
  }[];
};

export function differences(review: Review, next: PermissionKey[]) {
  const snapshot = (keys: PermissionKey[]) => ({
    userId: review.userId, tenantId: review.tenantId, role: review.role,
    effectiveAt: 0, // both sets represent the same in-memory proposal, never a scheduled change
    rights: keys.map(permission => ({ permission, scope: "tenant" as const, targetId: review.tenantId })),
  });
  return compareMembershipAccess(snapshot(review.current), snapshot(next));
}

export function validateSelection(review: Review, input: unknown): PermissionKey[] | null {
  if (!Array.isArray(input) || input.length > editableKeys.length ||
      new Set(input).size !== input.length || input.some(k => !editableKeys.includes(k))) return null;
  const selected = editableKeys.filter(k => input.includes(k));
  const changed = editableKeys.filter(k => selected.includes(k) !== review.current.includes(k));
  if (changed.some(k => !review.editable.includes(k))) return null;
  // Keep unrelated legacy manage-only pairs intact until explicitly edited.
  for (const {read, manage} of features) {
    if ((changed.includes(read) || changed.includes(manage)) &&
        selected.includes(manage) && !selected.includes(read)) return null;
  }
  return selected;
}

export function toggleSelection(review: Review, draft: PermissionKey[], key: PermissionKey) {
  const pair = features.find(f => f.read === key || f.manage === key);
  if (!pair || !review.editable.includes(key)) return null;
  const next = new Set(draft);
  if (next.has(key)) {
    next.delete(key);
    if (key === pair.read) next.delete(pair.manage);
  } else {
    next.add(key);
    if (key === pair.manage) next.add(pair.read);
  }
  const result = validateSelection(review, [...next]);
  if (!result) return null;
  return result.some(k => !draft.includes(k) && !review.editable.includes(k)) ? null : result;
}
