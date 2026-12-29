import "server-only";
import { resolveRuntimeIdentity } from "@/lib/server/runtime-identity";

/** The additive native read contract is not active until explicitly released.
 * Do not accept a copied preview config or a different data environment. */
export function nativeWorkReadEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.SCE_MOBILE_WORK_READ_ENABLED !== "true" ||
      !["stage", "prod", "production"].includes(env.APP_ENV?.trim().toLowerCase() ?? "")) return false;
  const runtime = resolveRuntimeIdentity(env);
  return (runtime.deploymentEnvironment === "STAGE" || runtime.deploymentEnvironment === "PRODUCTION") &&
    runtime.dataEnvironment === runtime.deploymentEnvironment &&
    runtime.databaseFingerprintMatchesConfiguredTarget;
}
