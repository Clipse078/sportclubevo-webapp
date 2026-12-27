import { PERMISSIONS as P, type PermissionKey } from "./permissions";
import { compareMembershipAccess, type SystemAccessRole } from "./access-review";
import type { DomainCapabilityReview } from "./domain-access-policy";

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
  { name: "Saisons", read: P.SEASONS_VIEW, manage: P.SEASONS_MANAGE },
  { name: "Wettbewerbe", read: P.COMPETITIONS_VIEW, manage: P.COMPETITIONS_MANAGE },
  { name: "Anlagen", read: P.FACILITIES_VIEW, manage: P.FACILITIES_MANAGE },
  { name: "Belegungsplanung", read: P.PLANNING_ALLOCATIONS_VIEW, manage: P.PLANNING_ALLOCATIONS_MANAGE },
  { name: "Vorhaben", read: P.INITIATIVES_VIEW, manage: P.INITIATIVES_MANAGE },
] as const;

// Keep the existing key in the projection (including historical grants), but
// freeze ordinary edits until the legacy communication send dependency has
// its own reviewed, reconciled authorization contract.
export const editableKeys: PermissionKey[] = features.flatMap(f => [f.read, f.manage]);
export const requiresSeparateReview: readonly PermissionKey[] = [P.TEAMS_MANAGE];
export const ordinaryGrantKeys = editableKeys.filter(key => !requiresSeparateReview.includes(key));
export type Review = {
  canChangeAdmin?: boolean;
  canAssignUnit?: boolean;
  temporaryReads?: boolean;
  userId: string;
  tenantId: string;
  revision: string;
  role: SystemAccessRole;
  current: PermissionKey[];
  editable: PermissionKey[];
  individual: PermissionKey[];
  /** Known tenant rights from active club-wide roles before individual denials. Display only. */
  inherited?: PermissionKey[];
  separate: PermissionKey[];
  /** Existing live module rules; read-only, no record or delivery authority. */
  domainCapabilities?: DomainCapabilityReview;
  installed: PermissionKey[];
  /** Existing assignments with an inactive/invalid target; never disclose its foreign identity. */
  unavailableScopedAssignments?: number;
  scopedAssignments: { unit: string; includesChildren: boolean;
    edit?: { id: string; roleName: string; keys: PermissionKey[] } }[] | null;
  history: {
    time: string;
    byMe: boolean;
    added: PermissionKey[];
    removed: PermissionKey[];
  }[];
};

export function differences(review: Review, next: PermissionKey[]) {
  const snapshot = (keys: PermissionKey[]) => ({
    // The server revision includes both active membership IDs and update times.
    membershipBinding: review.revision,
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
  if (changed.some(k => !review.editable.includes(k) || requiresSeparateReview.includes(k))) return null;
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

export const accessTemplates = [
  { name: "Spielbetrieb lesen", keys: [P.TEAMS_VIEW, P.TRAININGS_VIEW, P.EVENTS_VIEW] },
  { name: "Saisonplanung lesen", keys: [P.SEASONS_VIEW, P.COMPETITIONS_VIEW, P.FACILITIES_VIEW] },
  { name: "Vereinsentwicklung lesen", keys: [P.TARGETS_VIEW, P.INITIATIVES_VIEW, P.TASKS_VIEW] },
] as const;

// A template only prepares the normal, server-reviewed draft. Never silently
// skip a missing capability or reinstate a right removed in this draft.
export function templateDraft(review: Review, draft: PermissionKey[], keys: readonly PermissionKey[]) {
  const additions = keys.filter(key => !draft.includes(key));
  if (!additions.length || additions.some(key => review.current.includes(key) || review.individual.includes(key) ||
    !review.installed.includes(key) || !review.editable.includes(key))) return null;
  return validateSelection(review, [...draft, ...additions]);
}

export function copyableRights(target: Review, draft: PermissionKey[], source: Review) {
  if (source.tenantId !== target.tenantId || source.userId === target.userId ||
      source.role !== "USER" || target.role !== "USER" || !source.editable.length) return [];
  const allowed = (key: PermissionKey) => ordinaryGrantKeys.includes(key) && source.current.includes(key) &&
    source.installed.includes(key) && source.editable.includes(key) &&
    target.installed.includes(key) && target.editable.includes(key) &&
    !target.individual.includes(key) && !target.current.includes(key) && !draft.includes(key);
  const additions: PermissionKey[] = [];
  for (const { read, manage } of features) {
    if (allowed(read)) additions.push(read);
    if (allowed(manage) && source.current.includes(read) &&
        (draft.includes(read) || additions.includes(read))) additions.push(manage);
  }
  return additions;
}
