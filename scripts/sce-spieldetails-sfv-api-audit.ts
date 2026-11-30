/**
 * Read-only SFV Club API field audit for Spieldetails (no secrets, no person names in stdout).
 *
 * Usage:
 *   SCE_SPIELDETAILS_AUDIT_MATCH_ID=4405435 npx tsx scripts/sce-spieldetails-sfv-api-audit.ts
 *
 * Requires SFV_TOKEN_URL, SFV_APPLICATION_KEY, SFV_APPLICATION_PASS, SFV_CLUB_ID.
 */
import "dotenv/config";

import {
  fetchMatchDayBench,
  fetchMatchDayEvents,
  fetchMatchDayPlayers,
  fetchMatchDetail,
} from "@/lib/integrations/sfv/client";
import { getSfvConfigStatus } from "@/lib/integrations/sfv/config";
import { SfvError, toSafePublicError } from "@/lib/integrations/sfv/errors";

const OPENAPI_DOC_VERSION = "v26.10.20.4 (live swagger info.version)";
const SPEC_BASELINE = "SFV Club API Interface — stg-club-api-services.football.ch";

const matchId = Number.parseInt(process.env.SCE_SPIELDETAILS_AUDIT_MATCH_ID?.trim() ?? "4405435", 10);

function outcome(error: unknown): {
  outcome: string;
  code: string | null;
  upstreamHttpStatus: number | null;
  upstreamSubresource: string | null;
  upstreamCorrelationId: string | null;
} {
  if (error instanceof SfvError) {
    return {
      outcome: "error",
      code: error.code,
      upstreamHttpStatus: error.upstream?.upstreamHttpStatus ?? null,
      upstreamSubresource: error.upstream?.upstreamSubresource ?? null,
      upstreamCorrelationId: error.upstream?.upstreamCorrelationId ?? null,
    };
  }
  if (error instanceof Error) {
    const safe = toSafePublicError(error);
    return {
      outcome: "error",
      code: safe.code,
      upstreamHttpStatus: null,
      upstreamSubresource: null,
      upstreamCorrelationId: null,
    };
  }
  return {
    outcome: "error",
    code: "UNKNOWN",
    upstreamHttpStatus: null,
    upstreamSubresource: null,
    upstreamCorrelationId: null,
  };
}

function countBySide<T extends { isHomeTeam: boolean }>(rows: T[]): { home: number; away: number } {
  return {
    home: rows.filter((row) => row.isHomeTeam).length,
    away: rows.filter((row) => !row.isHomeTeam).length,
  };
}

function sampleShape<T extends object>(rows: T[]): Record<string, string> {
  const row = rows[0];
  if (!row) return {};
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      value === null ? "null" : value === undefined ? "undefined" : typeof value,
    ]),
  );
}

async function probe<T>(label: string, loader: () => Promise<T>): Promise<{
  endpoint: string;
  elapsedMs: number;
  outcome: string;
  code: string | null;
  detail?: Record<string, unknown>;
}> {
  const started = Date.now();
  try {
    const data = await loader();
    const elapsedMs = Date.now() - started;
    if (Array.isArray(data)) {
      const sideCounts = countBySide(data as Array<{ isHomeTeam: boolean }>);
      return {
        endpoint: label,
        elapsedMs,
        outcome: data.length === 0 ? "empty_success" : "populated_success",
        code: null,
        detail: {
          rowCount: data.length,
          sideCounts,
          fieldTypesSample: sampleShape(data as object[]),
        },
      };
    }
    return {
      endpoint: label,
      elapsedMs,
      outcome: "populated_success",
      code: null,
      detail: {
        keys: Object.keys(data as object),
        fieldTypesSample: sampleShape([data as object]),
      },
    };
  } catch (error) {
    const failed = outcome(error);
    return {
      endpoint: label,
      elapsedMs: Date.now() - started,
      outcome: failed.outcome,
      code: failed.code,
      detail: {
        upstreamHttpStatus: failed.upstreamHttpStatus,
        upstreamSubresource: failed.upstreamSubresource,
        upstreamCorrelationId: failed.upstreamCorrelationId,
      },
    };
  }
}

async function main() {
  const configStatus = getSfvConfigStatus();
  const report = {
    spec: {
      openapiDocumentVersion: OPENAPI_DOC_VERSION,
      specSource: SPEC_BASELINE,
      auditedEndpoints: [
        "GET /api/match/{matchId}",
        "GET /api/match/{matchId}/players",
        "GET /api/match/{matchId}/bench",
        "GET /api/match/{matchId}/events",
        "GET /api/match/{matchId}/referees (documented only — not called)",
      ],
    },
    configuration: {
      hasTokenUrl: configStatus.hasTokenUrl,
      hasApplicationKey: configStatus.hasApplicationKey,
      hasApplicationPass: configStatus.hasApplicationPass,
      hasClubId: configStatus.hasClubId,
      configurationComplete: configStatus.allValid,
    },
    probeMatchId: matchId,
    probes: [] as Awaited<ReturnType<typeof probe>>[],
  };

  if (!configStatus.allValid) {
    report.probes.push({
      endpoint: "CONFIGURATION",
      elapsedMs: 0,
      outcome: "configuration_missing",
      code: "CONFIGURATION_MISSING",
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  report.probes.push(await probe("GET /api/match/{matchId}", () => fetchMatchDetail(matchId)));
  report.probes.push(await probe("GET /api/match/{matchId}/players", () => fetchMatchDayPlayers(matchId)));
  report.probes.push(await probe("GET /api/match/{matchId}/bench", () => fetchMatchDayBench(matchId)));
  report.probes.push(await probe("GET /api/match/{matchId}/events", () => fetchMatchDayEvents(matchId)));

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error) => {
  console.error(toSafePublicError(error));
  process.exit(1);
});