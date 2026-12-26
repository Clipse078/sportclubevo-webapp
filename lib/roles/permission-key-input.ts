import { RoleValidationError } from "./errors";

/** A malformed replacement must never be interpreted as an empty grant set. */
export function parseRolePermissionKeys(value: unknown): string[] {
  if (!Array.isArray(value) || value.some(key =>
    typeof key !== "string" || key.length === 0 || key !== key.trim())) {
    throw new RoleValidationError("Berechtigungen müssen als gültige Schlüsselliste angegeben werden.");
  }
  if (new Set(value).size !== value.length) {
    throw new RoleValidationError("Die Berechtigungsliste enthält doppelte Schlüssel.");
  }
  return value;
}
