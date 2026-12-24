import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";

/** UI and POST /api/people must use the same established create permission.
 * No new grant: a people reader without either management key cannot create. */
export const PERSON_CREATE_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.PEOPLE_MANAGE,
  PERMISSIONS.TEAMS_MANAGE,
];
