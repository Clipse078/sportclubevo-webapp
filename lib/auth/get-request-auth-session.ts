import { startDashboardAuthTimer } from "@/lib/dashboard/preview-startup";
import { preparePreviewEngine, startPreviewPool } from "@/lib/db/prisma";
import { capacityPreview } from "@/lib/db/preview-capacity";
/**
 * SCE-PERF-02R1 — per-request deduplication for session resolution.
 * JWT/session decode runs once per server render; authorization still uses live RBAC.
 */

import { cache } from "react";
import { auth } from "@/auth";
import { recordSceHotfixLogin01DuplicateProbe } from "@/lib/incident/sce-hotfix-login-01-trace";

export const getRequestAuthSession = cache(async () => {
  recordSceHotfixLogin01DuplicateProbe("getRequestAuthSession");
  const finish = startDashboardAuthTimer();
  if (!finish) return auth();
  const warm = capacityPreview();
  if (warm) startPreviewPool();
  const session = auth();
  if (warm) preparePreviewEngine();
  const result = await session;
  finish();
  return result;
});
