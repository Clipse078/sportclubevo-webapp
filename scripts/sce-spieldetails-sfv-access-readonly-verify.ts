/**
 * Read-only SFV access probe — token vs match-events (no player payloads logged).
 * Requires STAGE-aligned DATABASE_URL + SFV env from tenant config (secrets not printed).
 */
import "dotenv/config";

import { findSfvConfigByTenantId } from "@/lib/integrations/sfv/tenant-config-repository";
import { fetchMatchDayEvents, fetchMatchDayPlayers } from "@/lib/integrations/sfv/client";
import { SfvError } from "@/lib/integrations/sfv/errors";
import { prisma } from "@/lib/db/prisma";

const TENANT_KEY = process.env.SCE_TENANT_KEY?.trim() || "fc-allschwil";
const SAMPLE_MATCH_ID = process.env.SCE_SPIELDETAILS_PROBE_MATCH_ID?.trim();

async function classifyError(error: unknown): string {
  if (error instanceof SfvError) return error.code;
  return "UNKNOWN";
}

async function main(): Promise<void> {
  const tenant = await prisma.tenant.findUnique({
    where: { key: TENANT_KEY },
    select: { id: true, key: true },
  });
  if (!tenant) {
    console.log(JSON.stringify({ error: "TENANT_NOT_FOUND" }, null, 2));
    process.exit(2);
  }

  const config = await findSfvConfigByTenantId(tenant.id);
  const tokenConfigured = Boolean(
    process.env.SFV_CLIENT_ID?.trim() && process.env.SFV_CLIENT_SECRET?.trim(),
  );

  let externalMatchId: number | null = null;
  if (SAMPLE_MATCH_ID) {
    const mapping = await prisma.matchExternalMapping.findFirst({
      where: { eventId: SAMPLE_MATCH_ID, provider: "SFV" },
      select: { externalMatchId: true },
    });
    externalMatchId = mapping?.externalMatchId ?? null;
  } else {
    const row = await prisma.event.findFirst({
      where: {
        tenantId: tenant.id,
        type: "MATCH",
        status: "COMPLETED",
        matchExternalMapping: { provider: "SFV" },
      },
      orderBy: { startAt: "desc" },
      select: { id: true, matchExternalMapping: { select: { externalMatchId: true } } },
    });
    externalMatchId = row?.matchExternalMapping?.externalMatchId ?? null;
  }

  const result: Record<string, unknown> = {
    tenantKey: tenant.key,
    sfvIntegrationEnabled: config?.enabled ?? false,
    tokenCredentialsConfigured: tokenConfigured,
    probeExternalMatchId: externalMatchId,
    players: "skipped",
    events: "skipped",
  };

  if (!externalMatchId) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  try {
    const players = await fetchMatchDayPlayers(externalMatchId);
    result.players = { status: "ok", rowCount: players.length };
  } catch (error) {
    result.players = { status: "error", code: await classifyError(error) };
  }

  try {
    const events = await fetchMatchDayEvents(externalMatchId);
    result.events = { status: "ok", rowCount: events.length };
  } catch (error) {
    result.events = { status: "error", code: await classifyError(error) };
  }

  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });