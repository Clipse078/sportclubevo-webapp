import { describe, expect, it } from "vitest";
import { matchesRegistrationReview, registrationPublication, validOrderedUnits, type RegistrationReview } from "../team-registration-review";

const review: RegistrationReview = { seasonId: "s", existingTeamId: null, websiteVisible: true, infoboardVisible: true, seasonIsActive: true, tenantWebsiteEnabled: true, rootWebsiteVisible: true, rootInfoboardVisible: true };
describe("registration review", () => {
  it("drafts cannot be published even with enabled inputs", () => {
    expect(registrationPublication("DRAFT", review)).toEqual({ website: false, defaultWebsite: false, infoboardEligible: false });
  });
  it("checks both root and season visibility and tenant website switch", () => {
    expect(registrationPublication("ACTIVE", review)).toEqual({ website: true, defaultWebsite: true, infoboardEligible: true });
    expect(registrationPublication("ACTIVE", { ...review, rootWebsiteVisible: false, rootInfoboardVisible: false })).toEqual({ website: false, defaultWebsite: false, infoboardEligible: false });
    expect(registrationPublication("ACTIVE", { ...review, tenantWebsiteEnabled: false }).website).toBe(false);
    expect(registrationPublication("ACTIVE", { ...review, seasonIsActive: false }).defaultWebsite).toBe(false);
  });
  it("rejects stale, malformed and partial review payloads", () => {
    expect(matchesRegistrationReview(review, review)).toBe(true);
    for (const field of [null, [], {}, { ...review, tenantWebsiteEnabled: false }, { ...review, seasonId: "other" }, { ...review, existingTeamId: "other" }, { ...review, websiteVisible: "true" }, { ...review, extra: true }]) expect(matchesRegistrationReview(field, review)).toBe(false);
  });
  it("requires unique ordered primary and secondaries", () => {
    expect(validOrderedUnits(["a", "b"], "a")).toBe(true);
    expect(validOrderedUnits(["b", "a"], "b")).toBe(true);
    for (const ids of [[], ["a","a"], ["a",""], [" a"]]) expect(validOrderedUnits(ids, "a")).toBe(false);
    expect(validOrderedUnits(["a","b"], "b")).toBe(false);
  });
});
