import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireCampaignSend } from "@/lib/communication/campaign/campaign-authorization";
import { requireSponsorAudienceSelect } from "@/lib/sponsoring/sponsor-authorization";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
import { loadCampaignSponsorOptions } from "@/lib/communication/campaign/campaign-sponsor-options";
import { prisma } from "@/lib/db/prisma";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  const tenant = await getActiveTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404, headers });
  }
  const scope = { tenantId: tenant.id, tenantKey: tenant.key, userId: session.user.id };
  try {
    await requireCampaignSend(scope);
    const options = await loadCampaignSponsorOptions(scope);
    if (!options.canPlanSponsorCampaign) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
    }
    const categories = await prisma.sponsorCategory.findMany({
      where: { tenantId: tenant.id, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    await requireCampaignSend(scope);
    await requireSponsorAudienceSelect(scope);
    return NextResponse.json({ organisations: options.organisations, categories }, { headers });
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
    }
    throw error;
  }
}
