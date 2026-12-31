import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { runDeploymentPreflight } from "../deployment-preflight";
import { getDatabaseFingerprintFromEffectivePrismaSource } from "../runtime-identity";

const PREVIEW_DATABASE_URL =
  "postgresql://u:p@preview-db.neon.tech:5432/preview_db";
const STAGE_DATABASE_URL =
  "postgresql://u:p@stage-db.neon.tech:5432/sce_stage";

const LOCAL_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "development",
  APP_ENV: "local",
};

const VALID_PREVIEW_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  VERCEL: "1",
  VERCEL_ENV: "preview",
  APP_ENV: "preview",
  NEXTAUTH_SECRET: "secret",
  DATABASE_URL: PREVIEW_DATABASE_URL,
  SCE_DATA_ENVIRONMENT: "STAGE",
  SCE_DATA_DATABASE_FINGERPRINT:
    getDatabaseFingerprintFromEffectivePrismaSource({
      NODE_ENV: "production",
      DATABASE_URL: PREVIEW_DATABASE_URL,
    })!,
  APP_BASE_URL: "https://preview.vercel.app",
  NEXTAUTH_URL: "https://preview.vercel.app",
};

const VALID_STAGE_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  VERCEL: "1",
  VERCEL_ENV: "production",
  APP_ENV: "stage",
  NEXTAUTH_SECRET: "stage-secret",
  DATABASE_URL: STAGE_DATABASE_URL,
  SCE_DATA_ENVIRONMENT: "STAGE",
  SCE_DATA_DATABASE_FINGERPRINT:
    getDatabaseFingerprintFromEffectivePrismaSource({
      NODE_ENV: "production",
      DATABASE_URL: STAGE_DATABASE_URL,
    })!,
  APP_BASE_URL: "https://stage.example.com",
  NEXTAUTH_URL: "https://stage.example.com",
};

describe("runDeploymentPreflight", () => {
  describe("local environment", () => {
    it("passes for a minimal local dev environment", () => {
      const result = runDeploymentPreflight(LOCAL_ENV);
      expect(result.pass).toBe(true);
    });

    it("produces only warnings (not errors) for incomplete local config", () => {
      const result = runDeploymentPreflight({ NODE_ENV: "development" });
      const errors = result.violations.filter((v) => v.severity === "error");
      expect(errors).toHaveLength(0);
    });
  });

  describe("valid deployed environments", () => {
    it("passes for a valid Preview environment", () => {
      const result = runDeploymentPreflight(VALID_PREVIEW_ENV);
      expect(result.pass).toBe(true);
      const errors = result.violations.filter((v) => v.severity === "error");
      expect(errors).toHaveLength(0);
    });

    it("warns when Preview has DATABASE_URL but no billing encryption key", () => {
      const result = runDeploymentPreflight(VALID_PREVIEW_ENV);
      expect(
        result.violations.some(
          (v) => v.code === "BILLING_ENCRYPTION_KEY_MISSING_PREVIEW",
        ),
      ).toBe(true);
    });

    it("fails when Preview DATABASE_URL fingerprint differs from STAGE_DB_URL", () => {
      const result = runDeploymentPreflight({
        ...VALID_PREVIEW_ENV,
        STAGE_DB_URL: "postgresql://u:p@stage-db.neon.tech:5432/sce_stage",
      });

      expect(result.pass).toBe(false);
      expect(
        result.violations.some((v) => v.code === "PREVIEW_NOT_TARGETING_STAGE_DB"),
      ).toBe(true);
    });

    it("passes for a valid STAGE environment", () => {
      const result = runDeploymentPreflight(VALID_STAGE_ENV);
      expect(result.pass).toBe(true);
    });

    it("fails closed when live Clubcorner activation is malformed", () => {
      const target = {
        tenantId: "club",
        clubNumber: "3502",
        databaseHost: "stage-db.neon.tech",
        databaseName: "sce_stage",
        membersSha256: "a".repeat(64),
        playersSha256: "b".repeat(64),
        approvalReference: "Reviewed source and destination",
      };
      expect(
        runDeploymentPreflight({
          ...VALID_STAGE_ENV,
          SCE_CLUBCORNER_LIVE_ENABLED: "true",
          SCE_CLUBCORNER_LIVE_TARGET: JSON.stringify(target),
        }).pass,
      ).toBe(true);
      for (const patch of [
        { SCE_CLUBCORNER_LIVE_ENABLED: "TRUE" },
        { SCE_CLUBCORNER_LIVE_ENABLED: "true" },
        {
          SCE_CLUBCORNER_LIVE_ENABLED: "true",
          SCE_CLUBCORNER_LIVE_TARGET: JSON.stringify({ ...target, databaseName: "other" }),
        },
      ]) {
        const result = runDeploymentPreflight({ ...VALID_STAGE_ENV, ...patch });
        expect(result.pass).toBe(false);
        expect(
          result.violations.some((violation) =>
            violation.code.startsWith("CLUBCORNER_LIVE_"),
          ),
        ).toBe(true);
      }
    });
    it("fails closed when live consent activation is malformed or incomplete", () => {
      const tenantId = "fc-allschwil";
      const signing = generateKeyPairSync("ed25519");
      const publicKey = signing.publicKey
        .export({ type: "spki", format: "pem" })
        .toString();
      const liveTarget = {
        origin: "https://fcallschwil.example.com",
        policyVersionId: "policy-v1",
        policyWordingHash: "a".repeat(64),
        templateVersionId: "template-v1",
        templateWordingHash: "b".repeat(64),
        approvalReference: "Approved production policy and template",
      };
      const validLiveConsentEnv = {
        ...VALID_STAGE_ENV,
        SCE_CONSENT_LIVE_ENABLED: "true",
        SCE_CONSENT_LIVE_DELIVERY_ENABLED: "true",
        SCE_CONSENT_INVITATION_SEND_ENABLED: "false",
        SCE_CONSENT_REMINDER_SEND_ENABLED: "false",
        SCE_CONSENT_LIVE_TENANTS: JSON.stringify({ [tenantId]: liveTarget }),
        SCE_CONSENT_LIVE_CODE_SECRET: Buffer.alloc(32, 3).toString("base64"),
        SCE_CONSENT_LIVE_SIGNING_KEY_ID: "key-v1",
        SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY: signing.privateKey
          .export({ type: "pkcs8", format: "pem" })
          .toString(),
        SCE_CONSENT_LIVE_VERIFICATION_KEYS: JSON.stringify({
          "key-v1": publicKey,
        }),
        SCE_CONSENT_INVITATION_KEY_ID: "invitation-v1",
        SCE_CONSENT_INVITATION_KEYS: JSON.stringify({
          "invitation-v1": Buffer.alloc(32, 4).toString("base64"),
        }),
        SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS: "86400",
        SCE_CONSENT_REMINDER_MAX_COUNT: "3",
        RESEND_API_KEY: "provider-test-key",
        EMAIL_FROM: "consent@example.com",
      };
      expect(runDeploymentPreflight(validLiveConsentEnv).pass).toBe(true);
      expect(
        runDeploymentPreflight({
          ...VALID_STAGE_ENV,
          SCE_CONSENT_LIVE_ENABLED: "false",
          SCE_CONSENT_LIVE_DELIVERY_ENABLED: "false",
          SCE_CONSENT_INVITATION_SEND_ENABLED: "false",
          SCE_CONSENT_REMINDER_SEND_ENABLED: "false",
          SCE_CONSENT_LIVE_TENANTS: "{}",
        }).pass,
      ).toBe(true);
      for (const patch of [
        { SCE_CONSENT_LIVE_ENABLED: "TRUE" },
        { SCE_CONSENT_LIVE_ENABLED: "false" },
        { SCE_CONSENT_LIVE_DELIVERY_ENABLED: "false" },
        { SCE_CONSENT_LIVE_TENANTS: "{}" },
        { SCE_CONSENT_LIVE_CODE_SECRET: "" },
        { SCE_CONSENT_INVITATION_KEYS: "{}" },
        { SCE_CONSENT_REMINDER_MAX_COUNT: "0" },
      ]) {
        const result = runDeploymentPreflight({
          ...validLiveConsentEnv,
          ...patch,
        });
        expect(result.pass).toBe(false);
        expect(
          result.violations.some((violation) =>
            violation.code.startsWith("CONSENT_LIVE_"),
          ),
        ).toBe(true);
      }
    });

  });

  describe("missing required auth configuration", () => {
    it("fails when NEXTAUTH_SECRET is absent in deployed context", () => {
      const env = { ...VALID_PREVIEW_ENV };
      Reflect.deleteProperty(env, "NEXTAUTH_SECRET");
      const result = runDeploymentPreflight(env);

      expect(result.pass).toBe(false);
      expect(
        result.violations.some((v) => v.code === "AUTH_SECRET_MISSING"),
      ).toBe(true);
    });

    it("fails when DATABASE_URL is absent in deployed context", () => {
      const env = { ...VALID_PREVIEW_ENV };
      Reflect.deleteProperty(env, "DATABASE_URL");
      const result = runDeploymentPreflight(env);

      expect(result.pass).toBe(false);
      expect(
        result.violations.some((v) => v.code === "DATABASE_URL_MISSING"),
      ).toBe(true);
    });
  });

  describe("environment/database identity mismatch", () => {
    it("allows configured APP_ENV=stage on a plain Preview because Preview classification is authoritative", () => {
      const result = runDeploymentPreflight({
        ...VALID_PREVIEW_ENV,
        APP_ENV: "stage",
      });

      expect(result.pass).toBe(true);
      expect(
        result.violations.some(
          (v) => v.code === "BILLING_ENCRYPTION_KEY_MISSING_PREVIEW",
        ),
      ).toBe(true);
    });

    it("does not flag APP_ENV=stage on a Vercel Custom Environment (VERCEL_TARGET_ENV set)", () => {
      const result = runDeploymentPreflight({
        ...VALID_PREVIEW_ENV,
        VERCEL_TARGET_ENV: "acceptance",
        APP_ENV: "stage",
        NEXTAUTH_SECRET: "s",
      });

      const mismatchErrors = result.violations.filter(
        (v) => v.code === "ENV_APP_ENV_VERCEL_MISMATCH",
      );
      expect(mismatchErrors).toHaveLength(0);
    });

    it("fails when STAGE points to an Acceptance database host", () => {
      const result = runDeploymentPreflight({
        ...VALID_STAGE_ENV,
        DATABASE_URL: "postgresql://u:p@acceptance-db.neon.tech:5432/sce_stage",
        ACCEPTANCE_DATABASE_HOST: "acceptance-db.neon.tech",
      });

      expect(result.pass).toBe(false);
      expect(
        result.violations.some((v) => v.code === "STAGE_TARGETING_ACCEPTANCE_DB"),
      ).toBe(true);
    });

    it("fails when Acceptance points to STAGE database host", () => {
      const result = runDeploymentPreflight({
        ...VALID_STAGE_ENV,
        VERCEL_ENV: "preview",
        VERCEL_TARGET_ENV: "acceptance",
        APP_ENV: "stage",
        DATABASE_URL: "postgresql://u:p@stage-db.neon.tech:5432/sce_acc",
        STAGE_DB_URL: "postgresql://u:p@stage-db.neon.tech:5432/sce_stage",
      });

      expect(result.pass).toBe(false);
      expect(
        result.violations.some(
          (v) => v.code === "ACCEPTANCE_TARGETING_STAGE_DB",
        ),
      ).toBe(true);
    });

    it("allows Preview when DATABASE_URL matches STAGE_DB_URL fingerprint", () => {
      const stageUrl = "postgresql://u:p@stage-db.neon.tech:5432/sce_stage";
      const result = runDeploymentPreflight({
        ...VALID_PREVIEW_ENV,
        DATABASE_URL: stageUrl,
        STAGE_DB_URL: stageUrl,
        SCE_DATA_DATABASE_FINGERPRINT:
          getDatabaseFingerprintFromEffectivePrismaSource({
            NODE_ENV: "production",
            DATABASE_URL: stageUrl,
          })!,
      });

      expect(result.pass).toBe(true);
      expect(
        result.violations.some(
          (v) => v.code === "BILLING_ENCRYPTION_KEY_MISSING_PREVIEW",
        ),
      ).toBe(true);
      expect(
        result.violations.some((v) => v.code === "PREVIEW_NOT_TARGETING_STAGE_DB"),
      ).toBe(false);
    });

    it("fails Preview when canonical tenant APP_BASE_URL differs from deployment host but VERCEL_URL is missing", () => {
      const result = runDeploymentPreflight({
        ...VALID_PREVIEW_ENV,
        APP_BASE_URL: "https://fcallschwil.sportclubevo.com",
        NEXTAUTH_URL: "https://fcallschwil.sportclubevo.com",
        VERCEL_URL: undefined,
      });

      expect(result.pass).toBe(false);
      expect(
        result.violations.some((v) => v.code === "PREVIEW_PUBLIC_ACTION_HOST_MISSING"),
      ).toBe(true);
    });

    it("fails Preview when only the database host matches STAGE_DB_URL but the database name differs", () => {
      const result = runDeploymentPreflight({
        ...VALID_PREVIEW_ENV,
        DATABASE_URL: "postgresql://u:p@stage-db.neon.tech:5432/stage_db",
        STAGE_DB_URL: "postgresql://u:p@stage-db.neon.tech:5432/sce_stage",
      });

      expect(result.pass).toBe(false);
      expect(
        result.violations.some((v) => v.code === "PREVIEW_NOT_TARGETING_STAGE_DB"),
      ).toBe(true);
    });
  });

  describe("malformed DATABASE_URL", () => {
    it("fails when DATABASE_URL is present but malformed", () => {
      const result = runDeploymentPreflight({
        ...VALID_PREVIEW_ENV,
        DATABASE_URL: "not-a-valid-url",
      });

      expect(result.pass).toBe(false);
      expect(
        result.violations.some((v) => v.code === "DATABASE_URL_MALFORMED"),
      ).toBe(true);
    });

    it("fails when DATABASE_URL has non-postgres scheme", () => {
      const result = runDeploymentPreflight({
        ...VALID_PREVIEW_ENV,
        DATABASE_URL: "mysql://u:p@db.example.com:3306/mydb",
      });

      expect(result.pass).toBe(false);
      expect(
        result.violations.some((v) => v.code === "DATABASE_URL_MALFORMED"),
      ).toBe(true);
    });
  });

  describe("unknown environment classification", () => {
    it("fails when deployed runtime has unknown classification", () => {
      const result = runDeploymentPreflight({
        NODE_ENV: "production",
        VERCEL: "1",
        VERCEL_ENV: "production",
        APP_ENV: "not-a-valid-env",
        NEXTAUTH_SECRET: "secret",
        DATABASE_URL: "postgresql://u:p@db.neon.tech:5432/db",
      });

      expect(result.pass).toBe(false);
      expect(
        result.violations.some((v) => v.code === "ENV_UNKNOWN"),
      ).toBe(true);
    });
  });

  describe("ordinary development must not be blocked", () => {
    it("local build without DATABASE_URL is a warning not an error", () => {
      const result = runDeploymentPreflight({
        NODE_ENV: "development",
        APP_ENV: "local",
      });

      expect(result.pass).toBe(true);
      const errors = result.violations.filter((v) => v.severity === "error");
      expect(errors).toHaveLength(0);
    });
  });
});

describe("isolated Staff Preview", () => {
  const DATABASE_URL = "postgresql://u:p@branch.neon.tech/sce_staff_preview";
  const pin = getDatabaseFingerprintFromEffectivePrismaSource({ NODE_ENV: "production", DATABASE_URL })!;
  const isolated = { ...VALID_PREVIEW_ENV, DATABASE_URL, DIRECT_URL: DATABASE_URL,
    SCE_DATA_ENVIRONMENT: "PREVIEW", SCE_DATA_DATABASE_FINGERPRINT: pin, SCE_ISOLATED_PREVIEW_FINGERPRINT: pin };
  it("accepts only a separately pinned Preview target", () => {
    expect(runDeploymentPreflight(isolated).pass).toBe(true);
    for (const invalid of [{ STAGE_DB_URL: STAGE_DATABASE_URL }, { DIRECT_URL: STAGE_DATABASE_URL },
      { SCE_ISOLATED_PREVIEW_FINGERPRINT: "wrong" }, { VERCEL_ENV: "production" },
      { SCE_ISOLATED_PREVIEW_FINGERPRINT: "" }, { SCE_DATA_DATABASE_FINGERPRINT: "wrong" }]) {
      expect(runDeploymentPreflight({ ...isolated, ...invalid }).pass).toBe(false);
    }
  });
});

describe("isolated synthetic consent Preview", () => {
  const database = "postgresql://u:p@synthetic.neon.tech/sce_consent_acceptance_20261215";
  const tenantId = "sce-consent-test-20261215";
  const origin = "https://synthetic.example.invalid";
  const pin = getDatabaseFingerprintFromEffectivePrismaSource({ NODE_ENV: "production", DATABASE_URL: database })!;
  const keys = generateKeyPairSync("ed25519");
  const env = { ...VALID_PREVIEW_ENV, NODE_ENV: "production",
    DATABASE_URL: database, DIRECT_URL: database, STAGE_DB_URL: "",
    SCE_DATA_ENVIRONMENT: "PREVIEW", SCE_DATA_DATABASE_FINGERPRINT: pin,
    SCE_ISOLATED_PREVIEW_FINGERPRINT: pin, VERCEL_GIT_COMMIT_REF: "feature/clubcorner-consent",
    SCE_CONSENT_SYNTHETIC_ENABLED: "true", SCE_CONSENT_DATABASE_URL: database,
    SCE_CONSENT_SYNTHETIC_TARGET: JSON.stringify({ tenantId, origin,
      databaseHost: "synthetic.neon.tech", databaseName: "sce_consent_acceptance_20261215",
      policyVersionId: "policy-v1", policyWordingHash: "a".repeat(64), keyId: "key-v1" }),
    SCE_CONSENT_CAMPAIGN_ACCEPTANCE_TARGET: JSON.stringify({ tenantId,
      templateVersionId: "template-v1", templateWordingHash: "b".repeat(64) }),
    SCE_CONSENT_SIGNING_PRIVATE_KEY: keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    SCE_CONSENT_VERIFICATION_KEYS: JSON.stringify({ "key-v1": keys.publicKey.export({ type: "spki", format: "pem" }).toString() }),
    SCE_CONSENT_CODE_SECRET: Buffer.alloc(32, 1).toString("base64"),
    SCE_CONSENT_SYNTHETIC_INBOX_KEY: Buffer.alloc(32, 2).toString("base64"),
  };
  it("accepts the validated synthetic runtime with independently pinned Preview data", () => {
    expect(runDeploymentPreflight(env).pass).toBe(true);
    expect(runDeploymentPreflight({ ...env, NODE_ENV: undefined }).pass).toBe(true);
  });
  it("recognizes only the exact PR #1085 branch with the approved QA database, tenant and explicit disabled flags", () => {
    const followup = { ...env, VERCEL_GIT_COMMIT_REF: "feature/consent-audience-preview-continuity",
      SCE_CLUBCORNER_LIVE_ENABLED:"false",SCE_CONSENT_LIVE_ENABLED:"false",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"false",SCE_CONSENT_INVITATION_SEND_ENABLED:"false",SCE_CONSENT_REMINDER_SEND_ENABLED:"false" };
    expect(runDeploymentPreflight(followup).pass).toBe(true);
    expect(runDeploymentPreflight({ ...followup, SCE_CONSENT_INVITATION_SEND_ENABLED: "true" }).pass).toBe(false);
    expect(runDeploymentPreflight({ ...followup, VERCEL_GIT_COMMIT_REF: "feature/consent-audience-preview-continuity-extra" }).pass).toBe(false);
    expect(runDeploymentPreflight({ ...followup, SCE_CONSENT_LIVE_ENABLED: undefined }).pass).toBe(false);
  });
  it.each([
    { STAGE_DB_URL: STAGE_DATABASE_URL }, { DIRECT_URL: STAGE_DATABASE_URL },
    { SCE_ISOLATED_PREVIEW_FINGERPRINT: "wrong" }, { SCE_DATA_DATABASE_FINGERPRINT: "wrong" },
    { SCE_DATA_ENVIRONMENT: "STAGE" }, { VERCEL_ENV: "production" },
    { VERCEL_GIT_COMMIT_REF: "another-branch" }, { SCE_CONSENT_SIGNING_PRIVATE_KEY: "" },
    { SCE_CONSENT_DATABASE_URL: STAGE_DATABASE_URL }, { SCE_CONSENT_INVITATION_SEND_ENABLED: "true" },
    { SCE_CONSENT_CAMPAIGN_ACCEPTANCE_TARGET: "{}" },
  ])("rejects drift without relaxing ordinary Preview checks: %j", (drift) => {
    expect(runDeploymentPreflight({ ...env, ...drift }).pass).toBe(false);
  });
});
