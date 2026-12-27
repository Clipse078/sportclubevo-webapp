import type { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import {
  discoverCommunicationAudienceTargets,
  type CommunicationAudienceDiscoverCategory,
  type CommunicationAudienceSearchKind,
} from "@/lib/communication/audience/communication-audience-search-service";
import {
  parseSelectorSourceTypesParamStrict,
  selectorTypeToCommunicationSearchKind,
} from "@/lib/sce/list-selector/communication-bridge";
import { resolveCommunicationAudienceCapabilities, audienceCapabilitiesNarrowed } from "@/lib/communication/audience/communication-audience-capabilities";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import {
  parseCommunicationAudienceDiscoverContextParam,
  type CommunicationAudienceDiscoverContextParam,
} from "@/lib/sce/list-selector/selector-authorization-context";
import { sceSelectorDiscoverApiErrorBody } from "@/lib/sce/list-selector/selector-discover-api-errors";
import type { SceSelectorGroupCursors, SceSelectorSourceType } from "@/lib/sce/list-selector/types";

export const dynamic = "force-dynamic";

function parseContextRef(
  param: CommunicationAudienceDiscoverContextParam,
  tenantId: string,
): CommunicationContextRef {
  if (param === "DIRECT") return { kind: "DIRECT", tenantId };
  return { kind: "ORGANISATION", tenantId };
}

function parseCategory(value: string | null): CommunicationAudienceDiscoverCategory {
  if (
    value === "person" ||
    value === "team" ||
    value === "orgUnit" ||
    value === "role" ||
    value === "targetGroup" ||
    value === "external"
  ) {
    return value;
  }
  return "all";
}

function enabledKindsFromCapabilities(
  capabilities: Awaited<ReturnType<typeof resolveCommunicationAudienceCapabilities>>,
): CommunicationAudienceSearchKind[] {
  const kinds: CommunicationAudienceSearchKind[] = [];
  if (capabilities.persons) kinds.push("person");
  if (capabilities.teams) kinds.push("team");
  if (capabilities.orgUnits) kinds.push("orgUnit");
  if (capabilities.roles) kinds.push("role");
  if (capabilities.targetGroups) kinds.push("targetGroup");
  if (capabilities.externalContacts) kinds.push("external");
  return kinds;
}

function parseGroupCursors(raw: string | null): SceSelectorGroupCursors | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, string | null>;
    if (!parsed || typeof parsed !== "object") return undefined;
    const out: SceSelectorGroupCursors = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" || value === null) {
        out[key as SceSelectorSourceType] = value;
      }
    }
    return Object.keys(out).length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

function logDiscoverEvent(
  correlationId: string,
  event: Record<string, string | number | boolean | null | undefined>,
) {
  console.info(
    JSON.stringify({
      scope: "communication.audience.discover",
      correlationId,
      ...event,
    }),
  );
}

export async function GET(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  const correlationId = `sce-discover-${startedAt}`;

  const session = await auth();
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  const tenant = await getActiveTenant();
  if (!tenant || !userId) {
    logDiscoverEvent(correlationId, {
      phase: "auth",
      authenticated: false,
      httpStatus: 401,
      durationMs: Date.now() - startedAt,
    });
    return privateInboxJson({ error: sceSelectorDiscoverApiErrorBody(401) },401);
  }

  const url = new URL(request.url);
  const rawContextParam = url.searchParams.get("context");
  const discoverContextParam =
    rawContextParam == null || rawContextParam === ""
      ? "ORGANISATION"
      : parseCommunicationAudienceDiscoverContextParam(rawContextParam);
  if (!discoverContextParam) {
    return privateInboxJson({ error: "Ungültiger Kontext.", groups: [] },400);
  }

  const context = parseContextRef(discoverContextParam, tenant.id);
  const query = url.searchParams.get("q") ?? "";
  const category = parseCategory(url.searchParams.get("category"));
  const rawSources = url.searchParams.get("sources");
  const cursors = parseGroupCursors(url.searchParams.get("cursors"));

  logDiscoverEvent(correlationId, {
    phase: "request_started",
    context: discoverContextParam,
    category,
    queryLength: query.length,
    tenantId: tenant.id,
    authenticated: true,
  });

  const authorityInput = {
    tenantId: tenant.id,
    userId,
    context,
    discoverContext: discoverContextParam,
  };
  const capabilities = await resolveCommunicationAudienceCapabilities(authorityInput);
  if (!Object.values(capabilities).some(Boolean)) {
    return privateInboxJson({error:sceSelectorDiscoverApiErrorBody(403),groups:[]},403);
  }

  let enabledKinds = enabledKindsFromCapabilities(capabilities);

  const sourceRequest = parseSelectorSourceTypesParamStrict(rawSources);
  if (sourceRequest.invalidTokens.length || sourceRequest.types?.includes("USER")) {
    return privateInboxJson({error:"Ungültige Zielgruppenquelle.",groups:[]},400);
  }
  const requestedSources = sourceRequest.types;
  if (requestedSources?.length) {
    const allowed = new Set(enabledKinds);
    enabledKinds = requestedSources
      .map((t) => selectorTypeToCommunicationSearchKind(t))
      .filter((k) => allowed.has(k));
  }

  if (enabledKinds.length === 0) {
    logDiscoverEvent(correlationId, {
      phase: "response_completed",
      permissionsResolved: true,
      enabledKinds: 0,
      groupCount: 0,
      optionCount: 0,
      noAccess: true,
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
    });
    return privateInboxJson({ groups: [], noAccess: true });
  }

  try {
    const groups = await discoverCommunicationAudienceTargets({
      tenantId: tenant.id,
      senderUserId: userId,
      context,
      discoverContext: discoverContextParam,
      query,
      category,
      enabledKinds,
      cursors,
    });

    const after = await resolveCommunicationAudienceCapabilities(authorityInput);
    if (audienceCapabilitiesNarrowed(capabilities,after)) return privateInboxJson({error:sceSelectorDiscoverApiErrorBody(403),groups:[]},403);
    const allowedGroups = groups.filter(group => enabledKinds.includes(group.kind));
    const optionCount = allowedGroups.reduce((sum, g) => sum + g.options.length, 0);
    logDiscoverEvent(correlationId, {
      phase: "response_completed",
      permissionsResolved: true,
      enabledKinds: enabledKinds.join(","),
      groupCount: allowedGroups.length,
      optionCount,
      noAccess: false,
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
    });

    return privateInboxJson({ groups: allowedGroups, noAccess: false });
  } catch (error) {
    logDiscoverEvent(correlationId, {
      phase: "response_error",
      permissionsResolved: true,
      errorClass: error instanceof Error ? error.name : "Error",
      httpStatus: 500,
      durationMs: Date.now() - startedAt,
    });
    return privateInboxJson({ error: sceSelectorDiscoverApiErrorBody(500), groups: [] },500);
  }
}
