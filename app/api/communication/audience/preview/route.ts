import type { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { resolveLiveDirectMessageScope } from "@/lib/communication/direct/live-direct-scope";
import type { DirectMessageScope } from "@/lib/communication/direct/route-access";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { previewCommunicationAudience } from "@/lib/communication/audience/communication-audience-preview-service";
import { validateCommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-validation";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import type { CommunicationPreferenceCategory } from "@/lib/communication/platform/preference-categories";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
import {
  requireClubCommunicationSend,
  requireClubCommunicationEngagementDetail,
} from "@/lib/communication/club/club-communication-authorization";
import { createOrganisationCommunicationContext } from "@/lib/communication/club/club-communication-context";
import {
  isPublicationPurpose, publicationPurposeBlock, type PublicationPurpose,
} from "@/lib/communication/preferences/publication-purpose";

export const dynamic = "force-dynamic";

function resolvePreviewContext(
  contextParam: string | undefined,
  tenantId: string,
): CommunicationContextRef {
  if (contextParam === "DIRECT") return { kind: "DIRECT", tenantId };
  return createOrganisationCommunicationContext(tenantId);
}

function resolveCategory(input: {
  contextParam: string | undefined;
  kind?: string;
  purpose?: PublicationPurpose;
}): CommunicationPreferenceCategory {
  if (input.contextParam === "DIRECT") return "CLUB_OPERATIONAL";
  if (input.purpose === "CLUB_INFORMATION") return "CLUB_INFORMATION";
  if (input.contextParam === "CAMPAIGN") return "SPONSOR_COMMERCIAL";
  if (input.kind === "ANNOUNCEMENT") return "CLUB_INFORMATION";
  return "CLUB_OPERATIONAL";
}

export async function POST(request: Request): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  const tenant = await getActiveTenant();
  if (!tenant || !userId) {
    return privateInboxJson({ error: "Nicht autorisiert." }, 401);
  }

  const body: {
    audienceSpec?: CommunicationAudienceSpec;
    context?: string;
    kind?: string;
    includeRecipientDetail?: boolean;
    purpose?: PublicationPurpose;
  } | null = await request.json().catch(() => null);
  const invalid = () => privateInboxJson({ error: "Zielgruppe oder Nachrichtentyp prüfen." }, 400);

  if (!body?.audienceSpec || (body.includeRecipientDetail !== undefined &&
    typeof body.includeRecipientDetail !== "boolean")) return invalid();
  const contextParam = body.context === undefined ? "ORGANISATION" : body.context;
  if (body.purpose !== undefined && (!isPublicationPurpose(body.purpose) ||
    (contextParam !== "ORGANISATION" && contextParam !== "CAMPAIGN"))) return invalid();
  if (!["DIRECT", "ORGANISATION", "CAMPAIGN", "TARGET_GROUP_MANAGEMENT"].includes(contextParam) ||
    ((contextParam === "ORGANISATION" || contextParam === "TARGET_GROUP_MANAGEMENT") &&
      body.kind !== undefined && !["MESSAGE", "ANNOUNCEMENT", "ALERT"].includes(body.kind))) return invalid();
  try {
    if (validateCommunicationAudienceSpec(body.audienceSpec)) return invalid();
  } catch {
    return invalid();
  }
  const context = resolvePreviewContext(contextParam, tenant.id);

  const actor = {tenantId: tenant.id, tenantKey: tenant.key, userId};
  let directScope: DirectMessageScope | null = null;
  const includeRecipientDetail = body.includeRecipientDetail === true;
  async function authorize() {
    if (context.kind === "DIRECT") {
      const current = await resolveLiveDirectMessageScope(actor);
      if (current === "NONE" || (directScope === "CLUB" && current !== "CLUB")) throw new TeamCommunicationForbiddenError();
      directScope = current;
    } else {
      await requireClubCommunicationSend(actor);
      if (includeRecipientDetail) {
        await requireClubCommunicationEngagementDetail(actor);
      }
    }
  }
  try {
    await authorize();
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) {
      return privateInboxJson({ error: "Kein Zugriff." }, 403);
    }
    throw error;
  }

  const restriction = publicationPurposeBlock(
    body.purpose === undefined ? null : { purpose: body.purpose }, body.audienceSpec,
  );
  if (restriction) return privateInboxJson({ error: restriction.message }, 422);

  const preview = await previewCommunicationAudience({
    tenantId: tenant.id,
    senderUserId: userId,
    audience: body.audienceSpec,
    context,
    category: resolveCategory({ contextParam, kind: body.kind, purpose: body.purpose }),
    includeRecipientDetail: body.includeRecipientDetail,
  });

  try {
    await authorize();
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) return privateInboxJson({ error: "Kein Zugriff." }, 403);
    throw error;
  }
  return privateInboxJson(preview);
}
