/**
 * GET /api/matchcenter/[matchId]/sfv-spieldetails
 *
 * Read-only, tenant-scoped SFV match-day details for completed first-team fixtures.
 * Resolves externalMatchId from MatchExternalMapping — never accepts provider IDs from clients.
 */

import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import {
  loadSfvSpieldetailsForMatchWithDiagnostics,
  mapSfvSpieldetailsAccessErrorToHttpStatus,
  SfvSpieldetailsAccessError,
  type SpieldetailsUpstreamSection,
} from "@/lib/matchcenter/sfv-spieldetails-service";

type Params = { params: Promise<{ matchId: string }> };

export const dynamic = "force-dynamic";

function parseSectionsParam(request: Request): SpieldetailsUpstreamSection[] | undefined {
  const raw = new URL(request.url).searchParams.get("sections")?.trim();
  if (!raw) return undefined;
  const parts = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const allowed = new Set<SpieldetailsUpstreamSection>(["players", "bench", "events"]);
  const sections = parts.filter((part): part is SpieldetailsUpstreamSection =>
    allowed.has(part as SpieldetailsUpstreamSection),
  );
  return sections.length > 0 ? sections : undefined;
}

export async function GET(request: Request, { params }: Params) {
  const auth = await requireApiAnyPermission([PERMISSIONS.EVENTS_VIEW, PERMISSIONS.EVENTS_MANAGE]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const tenantId = auth.session.user.activeTenantId;
  if (!tenantId) {
    return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  }

  const { matchId } = await params;

  const artificialDelayMs = Number.parseInt(
    process.env.SCE_SPIELDETAILS_FETCH_DELAY_MS?.trim() ?? "0",
    10,
  );
  if (
    process.env.APP_ENV === "test" &&
    Number.isFinite(artificialDelayMs) &&
    artificialDelayMs > 0
  ) {
    await new Promise((resolve) => setTimeout(resolve, artificialDelayMs));
  }

  const started = Date.now();
  try {
    const sections = parseSectionsParam(request);
    const { payload, diagnostics } = await loadSfvSpieldetailsForMatchWithDiagnostics(
      tenantId,
      matchId,
      sections ? { sections } : undefined,
    );
    const requestElapsedMs = Date.now() - started;
    const failingPhases = diagnostics.sections
      .filter((section) => section.errorCode)
      .map((section) => ({
        section: section.section,
        errorCode: section.errorCode,
        elapsedMs: section.elapsedMs,
      }));
    const routeOverheadMs = Math.max(
      0,
      requestElapsedMs - diagnostics.accessMs - diagnostics.sfvParallelMs - diagnostics.handlerOverheadMs,
    );
    console.info("[sfv-spieldetails]", {
      matchId,
      tenantId,
      requestElapsedMs,
      accessMs: diagnostics.accessMs,
      sfvParallelMs: diagnostics.sfvParallelMs,
      handlerOverheadMs: diagnostics.handlerOverheadMs,
      routeOverheadMs,
      loadState: payload.loadState,
      primaryFailureCode: diagnostics.primaryFailureCode,
      failingPhases: failingPhases.map((phase) => {
        const section = diagnostics.sections.find((entry) => entry.section === phase.section);
        return {
          ...phase,
          upstreamHttpStatus: section?.upstreamHttpStatus ?? null,
          upstreamSubresource: section?.upstreamSubresource ?? null,
          upstreamCorrelationId: section?.upstreamCorrelationId ?? null,
        };
      }),
      sectionStatus: payload.sectionStatus,
    });
    return NextResponse.json(
      {
        payload,
        meta: {
          elapsedMs: requestElapsedMs,
          requestElapsedMs,
          diagnostics,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof SfvSpieldetailsAccessError) {
      return NextResponse.json(
        { error: error.message, code: error.reason },
        { status: mapSfvSpieldetailsAccessErrorToHttpStatus(error.reason) },
      );
    }
    console.error("[sfv-spieldetails]", error);
    return NextResponse.json(
      { error: "Spieldetails konnten nicht geladen werden.", code: "INTERNAL" },
      { status: 500 },
    );
  }
}