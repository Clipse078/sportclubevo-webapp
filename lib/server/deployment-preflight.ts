/**
 * Fail-closed deployment preflight validation.
 *
 * Validates environment consistency before a build or deployment proceeds.
 * Returns a typed result so the CLI runner and tests can inspect violations
 * independently.
 *
 * Design contract:
 * - Tolerant of incomplete local/test environments (no errors, only warnings).
 * - Fails non-zero for deployed or semi-deployed contexts with serious issues.
 * - Never contacts a database or external service.
 * - Never prints secret values.
 */

import { clubcornerLiveExecutionPolicy } from "@/lib/clubcorner/execution-policy";
import { getRuntimeEnvironment } from "@/lib/env";
import { consentCampaignRuntimePolicy } from "@/lib/consent/campaign-runtime-policy";
import { inspectConsentReleaseConfiguration } from "@/lib/consent/release-readiness";
import { classifyDatabaseTarget } from "@/lib/server/operational-database-guard";
import { getDatabaseFingerprintFromUrl } from "@/lib/server/deployment-identity";
import { resolveRuntimeIdentity } from "@/lib/server/runtime-identity";
import { collectPrismaGeneratedEnumParityViolations } from "@/lib/server/prisma-generated-enum-parity";
import { collectPreviewPublicActionPreflightViolations } from "@/lib/server/deployment-public-action-preflight";

export type PreflightSeverity = "error" | "warning";

export type PreflightViolation = {
  code: string;
  severity: PreflightSeverity;
  message: string;
};

export type PreflightResult = {
  /** true when no errors are present (warnings are allowed). */
  pass: boolean;
  violations: PreflightViolation[];
};

function error(code: string, message: string): PreflightViolation {
  return { code, severity: "error", message };
}

function warning(code: string, message: string): PreflightViolation {
  return { code, severity: "warning", message };
}

function safeReadOptional(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function extractDatabaseHost(url: string): string | null {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

/**
 * Run the deployment preflight checks against the supplied environment.
 *
 * Does NOT mutate state or contact external services.
 */
export function runDeploymentPreflight(
  processEnv: NodeJS.ProcessEnv = process.env,
): PreflightResult {
  const violations: PreflightViolation[] = [];

  const runtime = getRuntimeEnvironment({
    ...processEnv,
    NODE_ENV: processEnv.NODE_ENV ?? "development",
  });

  // In local/test environments we only emit advisory warnings — never hard
  // errors that would break `npm run build` on a developer machine.
  const isDeployedContext =
    runtime.isDeployed ||
    runtime.isPreview ||
    runtime.isAcceptance ||
    runtime.isStage ||
    runtime.isProd;

  const addViolation = isDeployedContext
    ? (v: PreflightViolation) => violations.push(v)
    : (v: PreflightViolation) =>
        violations.push({ ...v, severity: "warning" as const });

  // ── (1) Environment classification ──────────────────────────────────────
  if (runtime.isUnknown && isDeployedContext) {
    addViolation(
      error(
        "ENV_UNKNOWN",
        "Deployed runtime environment classification is unknown. " +
          "Check APP_ENV and VERCEL_ENV/VERCEL_TARGET_ENV values.",
      ),
    );
  }

  // ── (2) Required auth configuration for deployed runtimes ───────────────
  if (isDeployedContext) {
    if (!runtime.hasNextAuthSecret) {
      addViolation(
        error(
          "AUTH_SECRET_MISSING",
          "NEXTAUTH_SECRET (or AUTH_SECRET) is not configured. " +
            "Authentication will fail closed.",
        ),
      );
    }

    if (!runtime.hasDatabaseUrl) {
      addViolation(
        error(
          "DATABASE_URL_MISSING",
          "DATABASE_URL is not configured for a deployed runtime.",
        ),
      );
    }
  }

  // ── (3) DATABASE_URL structural integrity ────────────────────────────────
  const rawDatabaseUrl = safeReadOptional(processEnv.DATABASE_URL);
  if (rawDatabaseUrl) {
    const dbTarget = classifyDatabaseTarget(rawDatabaseUrl);
    if (dbTarget === "unknown") {
      addViolation(
        error(
          "DATABASE_URL_MALFORMED",
          "DATABASE_URL is present but not a valid postgresql:// URL.",
        ),
      );
    }

    // Warn if a deployed, non-local environment uses a loopback database
    if (isDeployedContext && dbTarget === "local") {
      addViolation(
        error(
          "DATABASE_LOCALHOST_IN_DEPLOYMENT",
          "DATABASE_URL points to a local/loopback host in a deployed context.",
        ),
      );
    }
  }

  // ── (4) Explicit live Clubcorner activation ───────────────────────────────
  const clubcornerLiveFlag = safeReadOptional(
    processEnv.SCE_CLUBCORNER_LIVE_ENABLED,
  );
  if (
    isDeployedContext &&
    clubcornerLiveFlag &&
    clubcornerLiveFlag !== "true" &&
    clubcornerLiveFlag !== "false"
  ) {
    addViolation(
      error(
        "CLUBCORNER_LIVE_FLAG_INVALID",
        "SCE_CLUBCORNER_LIVE_ENABLED must be exactly true or false.",
      ),
    );
  } else if (isDeployedContext && clubcornerLiveFlag === "true") {
    let tenantId = "";
    try {
      const target = JSON.parse(processEnv.SCE_CLUBCORNER_LIVE_TARGET ?? "");
      tenantId = typeof target?.tenantId === "string" ? target.tenantId : "";
    } catch {
      // The policy below reports disabled for malformed or missing targets.
    }
    if (!clubcornerLiveExecutionPolicy(processEnv, tenantId).enabled) {
      addViolation(
        error(
          "CLUBCORNER_LIVE_CONFIGURATION_INVALID",
          "Live Clubcorner import is enabled but its tenant, database, source or approval binding is invalid.",
        ),
      );
    }
  }

  // ── (5) Explicit live consent activation ──────────────────────────────────
  const consentLiveFlags = [
    "SCE_CONSENT_LIVE_ENABLED",
    "SCE_CONSENT_LIVE_DELIVERY_ENABLED",
    "SCE_CONSENT_INVITATION_SEND_ENABLED",
    "SCE_CONSENT_REMINDER_SEND_ENABLED",
  ] as const;
  const invalidConsentLiveFlag = consentLiveFlags.find((name) => {
    const value = safeReadOptional(processEnv[name]);
    return value !== null && value !== "true" && value !== "false";
  });
  if (isDeployedContext && invalidConsentLiveFlag) {
    addViolation(
      error(
        "CONSENT_LIVE_FLAG_INVALID",
        `${invalidConsentLiveFlag} must be exactly true or false.`,
      ),
    );
  } else if (
    isDeployedContext &&
    consentLiveFlags.some((name) => processEnv[name] === "true")
  ) {
    const baseRuntimeEnabled =
      processEnv.SCE_CONSENT_LIVE_ENABLED === "true" &&
      processEnv.SCE_CONSENT_LIVE_DELIVERY_ENABLED === "true";
    if (!baseRuntimeEnabled) {
      addViolation(
        error(
          "CONSENT_LIVE_ACTIVATION_INCOMPLETE",
          "Any live consent capability requires both SCE_CONSENT_LIVE_ENABLED and SCE_CONSENT_LIVE_DELIVERY_ENABLED.",
        ),
      );
    } else {
      let tenantIds: string[] = [];
      try {
        const targets = JSON.parse(processEnv.SCE_CONSENT_LIVE_TENANTS ?? "");
        if (targets && typeof targets === "object" && !Array.isArray(targets)) {
          tenantIds = Object.keys(targets);
        }
      } catch {
        // The readiness inspection below fails closed for a missing target set.
      }
      const configurationValid =
        tenantIds.length > 0 &&
        tenantIds.every((tenantId) => {
          try {
            return inspectConsentReleaseConfiguration(
              processEnv,
              tenantId,
            ).configurationValid;
          } catch {
            return false;
          }
        });
      if (!configurationValid) {
        addViolation(
          error(
            "CONSENT_LIVE_CONFIGURATION_INVALID",
            "A live consent capability is enabled but one or more tenant, signing, invitation, provider, verification or reminder bindings are invalid.",
          ),
        );
      }
    }
  }

  // ── (6) Canonical deployment/data identity ───────────────────────────────
  const isolatedPin = safeReadOptional(processEnv.SCE_ISOLATED_PREVIEW_FINGERPRINT);
  const identity = resolveRuntimeIdentity(processEnv);
  const syntheticTenant = (() => {
    try { return JSON.parse(processEnv.SCE_CONSENT_CAMPAIGN_ACCEPTANCE_TARGET ?? "").tenantId; }
    catch { return null; }
  })();
  const syntheticCampaign = typeof syntheticTenant === "string"
    ? consentCampaignRuntimePolicy({ ...processEnv, NODE_ENV: processEnv.NODE_ENV ?? "production" }, syntheticTenant) : null;
  const isolatedConsent = syntheticCampaign?.mode === "SYNTHETIC";
  const isolatedPreview = !!isolatedPin &&
    processEnv.VERCEL_ENV === "preview" &&
    identity.deploymentEnvironment === "PREVIEW" &&
    identity.dataEnvironment === "PREVIEW" &&
    identity.databaseFingerprint === isolatedPin &&
    !!rawDatabaseUrl &&
    (isolatedConsent || /^postgres(ql)?:\/\/[^/]+\/sce_[a-z0-9_]+_preview(?:\?|$)/i.test(rawDatabaseUrl)) &&
    (!processEnv.DIRECT_URL || processEnv.DIRECT_URL === rawDatabaseUrl) &&
    !processEnv.STAGE_DB_URL?.trim();
  if (isolatedPin && !isolatedPreview) {
    addViolation(error("ISOLATED_PREVIEW_INVALID", "Isolated Preview requires a pinned Preview database and no shared STAGE reference." +
      (typeof syntheticTenant === "string" ? ` Synthetic binding checks: runtime=${isolatedConsent}; dataPin=${identity.databaseFingerprint === isolatedPin}; direct=${!processEnv.DIRECT_URL || processEnv.DIRECT_URL === rawDatabaseUrl}; stageAbsent=${!processEnv.STAGE_DB_URL?.trim()}.` : "")));
  }
  if (isDeployedContext) {
    if (identity.dataEnvironment === "UNKNOWN") {
      addViolation(
        error(
          "DATA_ENVIRONMENT_MISSING_OR_INVALID",
          "SCE_DATA_ENVIRONMENT must explicitly identify PRODUCTION, STAGE, PREVIEW, ACCEPTANCE, or LOCAL.",
        ),
      );
    }
    if (!identity.databaseFingerprintConfigured) {
      addViolation(
        error(
          "DATA_DATABASE_FINGERPRINT_MISSING",
          "SCE_DATA_DATABASE_FINGERPRINT must attest the effective Prisma database target.",
        ),
      );
    } else if (!identity.databaseFingerprintMatchesConfiguredTarget) {
      addViolation(
        error(
          "DATA_DATABASE_FINGERPRINT_MISMATCH",
          "The effective Prisma database does not match SCE_DATA_DATABASE_FINGERPRINT.",
        ),
      );
    }
    if (
      identity.deploymentEnvironment === "PREVIEW" && !isolatedPreview &&
      identity.dataEnvironment !== "STAGE"
    ) {
      addViolation(
        error(
          "PREVIEW_DATA_ENVIRONMENT_NOT_STAGE",
          "Standard PR Preview billing must explicitly use SCE_DATA_ENVIRONMENT=STAGE.",
        ),
      );
    }
    if (
      identity.deploymentEnvironment === "STAGE" &&
      identity.dataEnvironment !== "STAGE"
    ) {
      addViolation(
        error("STAGE_DATA_ENVIRONMENT_MISMATCH", "STAGE must use STAGE data."),
      );
    }
    if (
      identity.deploymentEnvironment === "PRODUCTION" &&
      identity.dataEnvironment !== "PRODUCTION"
    ) {
      addViolation(
        error(
          "PRODUCTION_DATA_ENVIRONMENT_MISMATCH",
          "PRODUCTION must use PRODUCTION data.",
        ),
      );
    }
  }

  // ── (5) Acceptance/STAGE cross-contamination detection ───────────────────
  // When the operator has provided explicit reference host variables we can
  // detect cross-environment database wiring. This does not hardcode any
  // specific host — it uses only the env vars the operator supplies.
  const acceptanceDatabaseHost = safeReadOptional(
    processEnv.ACCEPTANCE_DATABASE_HOST,
  );
  const currentDatabaseHost = rawDatabaseUrl
    ? extractDatabaseHost(rawDatabaseUrl)
    : null;

  if (acceptanceDatabaseHost && currentDatabaseHost && rawDatabaseUrl) {
    const isPointingAtAcceptance =
      currentDatabaseHost.toLowerCase() ===
      acceptanceDatabaseHost.toLowerCase();

    if (runtime.isStage && isPointingAtAcceptance) {
      addViolation(
        error(
          "STAGE_TARGETING_ACCEPTANCE_DB",
          "STAGE environment is targeting an Acceptance database host. " +
            "This is a cross-environment contamination. Verify DATABASE_URL.",
        ),
      );
    }

    if (runtime.isProd && isPointingAtAcceptance) {
      addViolation(
        error(
          "PROD_TARGETING_ACCEPTANCE_DB",
          "PROD environment is targeting an Acceptance database host. " +
            "Verify DATABASE_URL.",
        ),
      );
    }

    if (runtime.isAcceptance && !isPointingAtAcceptance) {
      addViolation(
        error(
          "ACCEPTANCE_NOT_TARGETING_ACCEPTANCE_DB",
          "Acceptance environment DATABASE_URL does not match the expected " +
            "Acceptance database host. Verify DATABASE_URL and ACCEPTANCE_DATABASE_HOST.",
        ),
      );
    }
  }

  // ── (6) Legacy STAGE_DB_URL reference check ─────────────────────────────
  // Preview -> configured persistent STAGE is an intentional current
  // architecture. The reference only guards Acceptance isolation.
  const stageReferenceUrl = safeReadOptional(processEnv.STAGE_DB_URL);
  if (stageReferenceUrl && currentDatabaseHost && rawDatabaseUrl) {
    const stageReferenceHost = extractDatabaseHost(stageReferenceUrl);
    if (stageReferenceHost) {
      const isPointingAtStage =
        currentDatabaseHost.toLowerCase() === stageReferenceHost.toLowerCase();

      if (runtime.isAcceptance && isPointingAtStage) {
        addViolation(
          error(
            "ACCEPTANCE_TARGETING_STAGE_DB",
            "Acceptance environment DATABASE_URL appears to target the STAGE database host. " +
              "This is a cross-environment contamination. Verify DATABASE_URL.",
          ),
        );
      }

      if (runtime.isPreview) {
        const stageFingerprint = getDatabaseFingerprintFromUrl(stageReferenceUrl);
        const previewFingerprint = getDatabaseFingerprintFromUrl(rawDatabaseUrl);
        if (
          stageFingerprint &&
          previewFingerprint &&
          stageFingerprint !== previewFingerprint
        ) {
          addViolation(
            error(
              "PREVIEW_NOT_TARGETING_STAGE_DB",
              "Preview DATABASE_URL does not match STAGE_DB_URL (database fingerprint mismatch). " +
                "Native billing camt.054 acceptance on PR Preview requires the STAGE DATABASE_URL " +
                "in the Vercel Preview scope.",
            ),
          );
        }
      }
    }
  }

  // ── (7) Native billing decryption on Preview/Acceptance ─────────────────
  if (
    (runtime.isPreview || runtime.isAcceptance) &&
    runtime.hasDatabaseUrl &&
    !runtime.hasBillingEncryptionKey
  ) {
    addViolation(
      warning(
        "BILLING_ENCRYPTION_KEY_MISSING_PREVIEW",
        "SCE_BILLING_ENCRYPTION_KEY is missing for a Preview/Acceptance deployment with DATABASE_URL. " +
          "Invoice PDF and delivery attachment generation will fail when decrypting BillingBankAccount fields. " +
          "Add the same key as STAGE Production to this deployment's Preview scope and redeploy.",
      ),
    );
  }

  // ── (8) Preview public capability link host (FIN-06E cross-deployment) ───
  if (runtime.isPreview || runtime.isAcceptance) {
    try {
      for (const violation of collectPreviewPublicActionPreflightViolations(processEnv)) {
        addViolation(violation);
      }
    } catch {
      // APP_BASE_URL validation is covered elsewhere.
    }
  }

  // ── (9) Prisma schema ↔ generated client enum parity ─────────────────────
  for (const violation of collectPrismaGeneratedEnumParityViolations()) {
    addViolation(violation);
  }

  // ── (10) Unsupported runtime classification ──────────────────────────────
  if (runtime.isUnknown && !isDeployedContext) {
    violations.push(
      warning(
        "ENV_UNKNOWN_LOCAL",
        "APP_ENV is set to an unknown/unsupported value. " +
          "Use one of: local, test, preview, acceptance, stage, prod.",
      ),
    );
  }

  const pass = violations.every((v) => v.severity !== "error");
  return { pass, violations };
}
