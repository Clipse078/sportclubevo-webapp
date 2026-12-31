import type { ActorContext } from "@/lib/visibility/actor-context";
import { getInitiativeById } from "@/lib/initiatives/queries";

const HUB = "/vereinsleitung/club-entwicklung";

/** Resolve old workspace bookmarks without restoring redundant navigation tabs.
 * The org unit must already have been verified for the current actor by the page.
 * A named legacy initiative is resolved through the authoritative scoped query;
 * inaccessible and missing records both fall back to the same hub URL.
 */
export async function resolveDevelopmentHubLegacyEntry(
  query: Readonly<Record<string, string>>,
  actor: ActorContext,
  validatedOrgUnitId?: string,
): Promise<string | null> {
  if (!query.ansicht && !query.bereiche && !query.initiativeId) return null;
  const params = new URLSearchParams();
  if (validatedOrgUnitId) params.set("orgEinheit", validatedOrgUnitId);
  for (const key of ["strategyId", "targetId", "fokus"] as const) {
    const value = query[key]?.trim();
    if (value) params.set(key, value);
  }
  // Prefer explicit strategy/goal context if provided. Otherwise restore the
  // exact accessible initiative instead of silently discarding the bookmark.
  if (query.initiativeId?.trim() && !params.has("strategyId") && !params.has("targetId") && !params.has("fokus")) {
    const initiative = await getInitiativeById(query.initiativeId.trim(), actor);
    if (initiative?.slug) return `/vereinsleitung/initiativen/${encodeURIComponent(initiative.slug)}`;
  }
  return HUB + (params.size ? `?${params.toString()}` : "");
}
