export const FUSSBALLSCHULE_COHORT = {
  tenantKey: "fc-allschwil",
  key: "spring-2027-saturday",
  label: "Frühling 2027 · Samstag",
} as const;

export function getFussballschuleCohortLabel(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const data = payload as Record<string, unknown>;
  return data.type === "FUSSBALLSCHULE" && data.cohortKey === FUSSBALLSCHULE_COHORT.key
    ? FUSSBALLSCHULE_COHORT.label
    : null;
}
