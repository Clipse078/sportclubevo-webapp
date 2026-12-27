import type { Link } from "./season-links";

/** Inspect all relation ownership, not just already filtered local links.
 * A foreign link must never be silently dropped from the primary count.
 * Return only local link IDs; the conflict marker carries no foreign data.
 */
export type OwnedLink = Link & { tenantId: string; orgUnit: { tenantId: string | null } };
export const seasonPlacementSelect = {
  tenantId: true, orgUnitId: true, isPrimary: true, displayOrder: true,
  orgUnit: { select: { tenantId: true } },
} as const;

export function scopedSeasonPlacements(tenantId: string, rows: OwnedLink[]) {
  const local = rows.filter(row => row.tenantId === tenantId && row.orgUnit.tenantId === tenantId);
  return {
    orgUnits: local.map(({ orgUnitId, isPrimary, displayOrder }) => ({ orgUnitId, isPrimary, displayOrder })),
    ...(local.length !== rows.length ? { ownershipConflict: true as const } : {}),
  };
}
