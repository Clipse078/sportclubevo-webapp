export const FUSSBALLSCHULE_COHORT = {
  tenantKey: "fc-allschwil",
  key: "summer-2027-saturday",
  label: "Sommer 2027 · Samstag",
} as const;

export function getFussballschuleCohortLabel(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const data = payload as Record<string, unknown>;
  if (data.type !== "FUSSBALLSCHULE") return null;
  if (data.cohortKey === FUSSBALLSCHULE_COHORT.key) return FUSSBALLSCHULE_COHORT.label;
  // Keep the previously stored pilot label available for existing inbox entries.
  return data.cohortKey === "spring-2027-saturday" ? "Frühling 2027 · Samstag" : null;
}