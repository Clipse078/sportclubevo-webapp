export type PermissionOverrideEffect = "ALLOW" | "DENY";

export type PermissionOverrideRow = {
  permissionKey: string;
  effect: PermissionOverrideEffect;
  /** Only temporary ALLOW entries expire. Existing rows have no deadline. */
  expiresAt?: Date | null;
};

/**
 * Canonical effective permission set:
 *   (roleBaseline ∪ explicitAllows) − explicitDenies
 */
export function applyPermissionOverrides(
  roleBaselineKeys: ReadonlySet<string>,
  overrides: readonly PermissionOverrideRow[],
  nowMs: number = Date.now(),
): Set<string> {
  const effective = new Set(roleBaselineKeys);
  // Evaluate a single instant for the entire snapshot. An expired exception
  // cannot remove access independently provided by another active source.
  for (const row of overrides) {
    if (row.effect !== "ALLOW") continue;
    const end = row.expiresAt;
    if (end == null || (end instanceof Date && Number.isFinite(nowMs) && end.getTime() > nowMs)) {
      effective.add(row.permissionKey);
    }
  }
  // Denial takes precedence even when sources arrive in a different order.
  for (const row of overrides) {
    if (row.effect !== "ALLOW") effective.delete(row.permissionKey);
  }
  return effective;
}

export function countIndividualOverrides(overrides: readonly PermissionOverrideRow[]): number {
  return overrides.length;
}

export function overridesRecordFromRows(
  rows: readonly PermissionOverrideRow[],
): Record<string, PermissionOverrideEffect> {
  const out: Record<string, PermissionOverrideEffect> = {};
  for (const row of rows) {
    if (row.expiresAt != null) {
      throw new Error("A temporary override cannot be converted to a permanent record");
    }
    if (out[row.permissionKey] !== "DENY") out[row.permissionKey] = row.effect;
  }
  return out;
}

export function overrideRowsFromRecord(
  record: Readonly<Record<string, PermissionOverrideEffect>>,
): PermissionOverrideRow[] {
  return Object.entries(record).map(([permissionKey, effect]) => ({
    permissionKey,
    effect,
  }));
}

/**
 * After a toggle changes the effective set, reconcile individual override rows
 * so redundant overrides (matching role baseline) are removed.
 */
export function reconcileOverridesFromEffectiveChange(
  roleBaseline: ReadonlySet<string>,
  nextEffective: ReadonlySet<string>,
): Record<string, PermissionOverrideEffect> {
  const overrides: Record<string, PermissionOverrideEffect> = {};
  const keys = new Set<string>([...roleBaseline, ...nextEffective]);
  for (const key of keys) {
    const baselineOn = roleBaseline.has(key);
    const effectiveOn = nextEffective.has(key);
    if (baselineOn === effectiveOn) continue;
    overrides[key] = effectiveOn ? "ALLOW" : "DENY";
  }
  return overrides;
}
