/** Rollout compatibility for the additive sponsor publication migration.
 * Only these two known missing columns can trigger the legacy read path.
 * Never classify unrelated schema, authorization or database failures as
 * unsupported publication. No migration or mutation is performed here.
 */
type VisibilityField = "infoboardVisible" | "websiteVisible";
export function isMissingSponsorVisibilityColumn(error: unknown, field?: VisibilityField): boolean {
  if (typeof error !== "object" || error === null || !("code" in error) || error.code !== "P2022") return false;
  const details = error as { message?: unknown; meta?: { modelName?: unknown; column?: unknown } };
  if (details.meta?.modelName !== undefined && details.meta.modelName !== "SponsorOrganisation") return false;
  const fields: VisibilityField[] = field ? [field] : ["infoboardVisible", "websiteVisible"];
  return fields.some(name =>
    details.meta?.column === `SponsorOrganisation.${name}` ||
    (details.meta?.modelName === "SponsorOrganisation" && details.meta?.column === name) ||
    (typeof details.message === "string" && details.message.includes(`\`SponsorOrganisation.${name}\``))
  );
}
