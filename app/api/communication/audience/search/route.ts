import type { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import {
  searchCommunicationAudienceTargets,
  type CommunicationAudienceSearchKind,
} from "@/lib/communication/audience/communication-audience-search-service";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";

import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { resolveCommunicationAudienceCapabilities, audienceCapabilitiesNarrowed, audienceSearchCapability } from "@/lib/communication/audience/communication-audience-capabilities";
import { parseCommunicationAudienceDiscoverContextParam } from "@/lib/sce/list-selector/selector-authorization-context";

export const dynamic = "force-dynamic";

function parseKind(value: unknown): CommunicationAudienceSearchKind | null {
  if (
    value === "person" ||
    value === "team" ||
    value === "orgUnit" ||
    value === "role" ||
    value === "targetGroup"
  ) {
    return value;
  }
  return null;
}

function parseContext(value: unknown, tenantId: string): CommunicationContextRef {
  if (value === "DIRECT") return { kind: "DIRECT", tenantId };
  if (value === "CAMPAIGN") return { kind: "ORGANISATION", tenantId };
  return { kind: "ORGANISATION", tenantId };
}

export async function GET(request: Request): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  const tenant = await getActiveTenant();
  if (!tenant || !userId) {
    return privateInboxJson({ error: "Nicht autorisiert." }, 401);
  }

  const url = new URL(request.url);
  const kind = parseKind(url.searchParams.get("kind"));
  const query = url.searchParams.get("q") ?? "";
  const contextParam = parseCommunicationAudienceDiscoverContextParam(url.searchParams.get("context") ?? "ORGANISATION");
  if (!contextParam) return privateInboxJson({error:"Ungültiger Kontext."},400);
  const context = parseContext(contextParam, tenant.id);

  if (!kind) {
    return privateInboxJson({ error: "Ungültiger Suchtyp." }, 400);
  }

  const authorityInput = {tenantId:tenant.id,userId,context,discoverContext:contextParam};
  const before = await resolveCommunicationAudienceCapabilities(authorityInput);
  if (!before[audienceSearchCapability[kind]]) return privateInboxJson({error:"Kein Zugriff."},403);

  const options = await searchCommunicationAudienceTargets({
    tenantId: tenant.id,
    senderUserId: userId,
    context,
    discoverContext: contextParam,
    kind,
    query,
  });

  const after = await resolveCommunicationAudienceCapabilities(authorityInput);
  if (audienceCapabilitiesNarrowed(before,after)) return privateInboxJson({error:"Kein Zugriff."},403);
  return privateInboxJson({ options });
}
