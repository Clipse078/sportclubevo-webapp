import "server-only";
import { configuredRecordByteScanner } from "../record-https-scanner";

// Deployment-specific opt-in. Never fall back to auth, mail or scanner secrets.
export function sponsorDeliveryConfig(tenantId: string, env: NodeJS.ProcessEnv = process.env) {
  const secret = env.SCE_SPONSOR_REVIEW_KEY_HEX;
  if (!tenantId || !env.SCE_SPONSOR_DELIVERY_TENANT?.split(",").includes(tenantId) ||
      !secret || !/^[a-f0-9]{64}$/.test(secret) ||
      !["preview", "production"].includes(env.VERCEL_ENV ?? "") ||
      env.SCE_SPONSOR_DELIVERY_ENV !== env.VERCEL_ENV) return null;
  const textOnly = env.SCE_SPONSOR_TEXT_ONLY === "true";
  const scanner = textOnly ? null : configuredRecordByteScanner(env);
  if (!scanner && !textOnly) return null;
  return { scanner, reviewKey: Buffer.from(secret, "hex") };
}
