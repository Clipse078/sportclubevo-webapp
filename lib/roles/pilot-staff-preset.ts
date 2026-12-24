import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";

const P = PERMISSIONS;

/**
 * Deliberately enumerated pilot preset. It grants no permission by itself.
 * Existing role creation/assignment, live delegation and tenant checks remain
 * authoritative. A newly added catalog permission is never included by default.
 */
export const PILOT_STAFF_PERMISSION_GROUPS = [
  { label: "Personen & Teams", keys: [P.PEOPLE_VIEW, P.PEOPLE_MANAGE, P.TEAMS_VIEW, P.TEAMS_MANAGE] },
  { label: "Planung & Spielbetrieb", keys: [P.SEASONS_VIEW, P.COMPETITIONS_VIEW, P.FACILITIES_VIEW, P.TRAININGS_VIEW, P.TRAININGS_MANAGE, P.EVENTS_VIEW, P.EVENTS_MANAGE, P.FIXTURES_VIEW, P.FIXTURES_CREATE, P.FIXTURES_EDIT_ALL, P.FIXTURES_SUBMIT_FOR_PUBLICATION, P.PLANNING_ALLOCATIONS_VIEW, P.PLANNING_ALLOCATIONS_MANAGE, P.WOCHENPLAN_MANAGE] },
  { label: "Vereinsbetrieb", keys: [P.ORG_VIEW, P.REGISTRATIONS_VIEW, P.REGISTRATIONS_EDIT, P.SPONSORING_VIEW, P.SPONSORING_MANAGE, P.TASKS_VIEW, P.TASKS_CREATE, P.TASKS_ASSIGN, P.TASKS_MANAGE, P.MELDUNGEN_SUBMIT, P.MELDUNGEN_HANDLE] },
  { label: "Dokumente & Kommunikation", keys: [P.WORKSPACE_VIEW, P.WORKSPACE_MANAGE, P.TENANT_DOCUMENTATION_VIEW, P.TENANT_DOCUMENTATION_EDIT, P.COMMUNICATION_TEAM_VIEW, P.COMMUNICATION_CLUB_VIEW, P.NEWS_VIEW, P.WEBSITE_VIEW, P.INFOBOARD_VIEW] },
] as const satisfies readonly { label: string; keys: readonly PermissionKey[] }[];

export const PILOT_STAFF_PERMISSION_KEYS: readonly PermissionKey[] =
  PILOT_STAFF_PERMISSION_GROUPS.flatMap<PermissionKey>((group) => [...group.keys]);

export const PILOT_STAFF_ROLE_NAME = "Club Staff";
export const PILOT_STAFF_ROLE_DESCRIPTION =
  "Operative Vereinsmitarbeit in freigegebenen Bereichen. Sensible Fachrechte und Administration separat.";

// Keep paired edit rights out of a partial preset when their corresponding
// read right cannot be delegated. Never infer additional permissions.
const READ_PREREQUISITES: Readonly<Partial<Record<PermissionKey, PermissionKey>>> = {
  [P.PEOPLE_MANAGE]: P.PEOPLE_VIEW,
  [P.TEAMS_MANAGE]: P.TEAMS_VIEW,
  [P.TRAININGS_MANAGE]: P.TRAININGS_VIEW,
  [P.EVENTS_MANAGE]: P.EVENTS_VIEW,
  [P.FIXTURES_CREATE]: P.FIXTURES_VIEW,
  [P.FIXTURES_EDIT_ALL]: P.FIXTURES_VIEW,
  [P.FIXTURES_SUBMIT_FOR_PUBLICATION]: P.FIXTURES_VIEW,
  [P.PLANNING_ALLOCATIONS_MANAGE]: P.PLANNING_ALLOCATIONS_VIEW,
  [P.WOCHENPLAN_MANAGE]: P.PLANNING_ALLOCATIONS_VIEW,
  [P.REGISTRATIONS_EDIT]: P.REGISTRATIONS_VIEW,
  [P.SPONSORING_MANAGE]: P.SPONSORING_VIEW,
  [P.TASKS_CREATE]: P.TASKS_VIEW,
  [P.TASKS_ASSIGN]: P.TASKS_VIEW,
  [P.TASKS_MANAGE]: P.TASKS_VIEW,
  [P.WORKSPACE_MANAGE]: P.WORKSPACE_VIEW,
  [P.TENANT_DOCUMENTATION_EDIT]: P.TENANT_DOCUMENTATION_VIEW,
};

export function previewPilotStaffPreset(
  catalogKeys: readonly string[],
  actorDelegatableKeys: readonly string[],
) {
  const catalog = new Set(catalogKeys);
  const actor = new Set(actorDelegatableKeys);
  const available = (key: PermissionKey) => catalog.has(key) && actor.has(key);
  const selectedKeys = PILOT_STAFF_PERMISSION_KEYS.filter((key) => {
    const read = READ_PREREQUISITES[key];
    return available(key) && (!read || available(read));
  });
  const selected = new Set(selectedKeys);
  const unavailableKeys = PILOT_STAFF_PERMISSION_KEYS.filter((key) => !selected.has(key));
  const groups = PILOT_STAFF_PERMISSION_GROUPS.map((group) => ({
    label: group.label,
    availableCount: group.keys.filter((key) => selected.has(key)).length,
    totalCount: group.keys.length,
  }));
  return { selectedKeys, unavailableKeys, groups };
}
