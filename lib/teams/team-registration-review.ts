export type RegistrationMode = "DRAFT" | "ACTIVE";

export type RegistrationReview = {
  seasonId: string;
  existingTeamId: string | null;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  seasonIsActive: boolean;
  tenantWebsiteEnabled: boolean;
  rootWebsiteVisible: boolean;
  rootInfoboardVisible: boolean;
};

export function matchesRegistrationReview(value: unknown, expected: RegistrationReview): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const supplied = value as Record<string, unknown>;
  return Object.keys(supplied).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, field]) => Object.hasOwn(supplied, key) && supplied[key] === field);
}

export function registrationPublication(mode: RegistrationMode, review: RegistrationReview) {
  return {
    website: mode === "ACTIVE" && review.websiteVisible && review.rootWebsiteVisible && review.tenantWebsiteEnabled,
    defaultWebsite: mode === "ACTIVE" && review.websiteVisible && review.rootWebsiteVisible && review.tenantWebsiteEnabled && review.seasonIsActive,
    infoboardEligible: mode === "ACTIVE" && review.infoboardVisible && review.rootInfoboardVisible,
  };
}

export function validOrderedUnits(ids: string[], primary: unknown): boolean {
  return ids.length > 0 && ids.every(id => id.trim() !== "" && id.trim() === id) &&
    new Set(ids).size === ids.length && primary === ids[0];
}
