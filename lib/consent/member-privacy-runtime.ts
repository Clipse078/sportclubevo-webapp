import "server-only";
import { resolveRuntimeIdentity } from "@/lib/server/runtime-identity";
import { isConsentLiveEnvironment, readConsentApprovedVersionPins } from "./live-runtime-policy";
import type { ConsentCampaignPolicyScope } from "./campaign-policy-readiness";

/** Read-only route switch. Independent of consent collection, invitation,
 * signing and delivery switches. Named previews and conflicting database identity
 * are ineligible even if configuration was copied from STAGE/PROD.
 */
export function memberPrivacyReadEnabled(env: NodeJS.ProcessEnv): boolean {
  if (env.SCE_MOBILE_PRIVACY_READ_ENABLED !== "true" || !isConsentLiveEnvironment(env) ||
      !["stage", "prod", "production"].includes(env.APP_ENV?.trim().toLowerCase() ?? "")) return false;
  const runtime = resolveRuntimeIdentity(env);
  return (runtime.deploymentEnvironment === "STAGE" || runtime.deploymentEnvironment === "PRODUCTION") &&
    runtime.dataEnvironment === runtime.deploymentEnvironment &&
    runtime.databaseFingerprintMatchesConfiguredTarget;
}

/** Never select a version from the client's arguments, newly approved rows, or
 * a synthetic test configuration. The canonical club approval reference is
 * independently present in SCE_CONSENT_LIVE_TENANTS.
 */
export function memberPrivacyPolicyScope(env: NodeJS.ProcessEnv, tenantId: string): ConsentCampaignPolicyScope | null {
  if (!memberPrivacyReadEnabled(env)) return null;
  const pins = readConsentApprovedVersionPins(env, tenantId);
  if (!pins) return null;
  const { templateVersionId, templateWordingHash, policyVersionId, policyWordingHash } = pins;
  return { tenantId, templateVersionId, templateWordingHash, policyVersionId, policyWordingHash };
}
