import { RoleValidationError } from "@/lib/roles/errors";

/** A missing or malformed review is never equivalent to an empty role list. */
export function parsePlatformRoleIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.some(id => typeof id !== "string" || !id.length || id.trim() !== id) ||
      new Set(value).size !== value.length) {
    throw new RoleValidationError("Rollen müssen als eindeutige, gültige ID-Liste angegeben werden.");
  }
  return value;
}
