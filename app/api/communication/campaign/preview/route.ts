import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { previewCampaignAudience } from "@/lib/communication/campaign/campaign-preview-service";
import { requireCampaignEngagementDetail, requireCampaignSend } from "@/lib/communication/campaign/campaign-authorization";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
import { isPublicationPurpose, publicationPurposeBlock } from "@/lib/communication/preferences/publication-purpose";
import { validateCommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-validation";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const tenant = await getActiveTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as {
    audienceSpec?: CommunicationAudienceSpec;
    includeRecipientDetail?: boolean;
    purpose?: unknown;
  } | null;
  try {
    if (!body?.audienceSpec || validateCommunicationAudienceSpec(body.audienceSpec) ||
      (body.purpose !== undefined && !isPublicationPurpose(body.purpose)) ||
      (body.includeRecipientDetail !== undefined && typeof body.includeRecipientDetail !== "boolean")) {
      return NextResponse.json({ error: "Bitte Zweck und Zielgruppe prüfen." }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Bitte die Zielgruppe prüfen." }, { status: 400 });
  }
  const actor = { tenantId: tenant.id, tenantKey: tenant.key, userId: session.user.id };
  try {
    await requireCampaignSend(actor);
    if (body.includeRecipientDetail) await requireCampaignEngagementDetail(actor);
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    throw error;
  }

  const restriction = publicationPurposeBlock(body.purpose === undefined ? null : { purpose: body.purpose }, body.audienceSpec);
  if (restriction) return NextResponse.json({ error: restriction.message }, { status: 422 });
  const preview = await previewCampaignAudience({
    tenantId: tenant.id,
    senderUserId: session.user.id,
    audience: body.audienceSpec,
    includeRecipientDetail: body.includeRecipientDetail === true,
  });
  return NextResponse.json(preview, { headers: { "Cache-Control": "private, no-store" } });
}
