import { communicationIsDraftOnly } from "@/lib/communication/acceptance-draft-policy";
import { listZielgruppenForManagement } from "@/lib/communication/zielgruppen/management-service";
import { loadCampaignSponsorOptions } from "./campaign-sponsor-options";
import { resolvePlatformTemplateAuthorization } from "@/lib/communication/templates/platform-template-authorization";
import { listPlatformCommunicationTemplates } from "@/lib/communication/templates/platform-template-service";
import { resolveTenantEventTimezone } from "@/lib/events/tenant-local-datetime";

export async function bootstrapCampaignComposer(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
  tenantTimezone: string | null;
}) {
  const targetGroups = await listZielgruppenForManagement({
    tenantId: input.tenantId,
    statusFilter: "ACTIVE",
  });

  const sponsorOptions = await loadCampaignSponsorOptions(input);

  const templateAuthz = await resolvePlatformTemplateAuthorization({
    tenantId: input.tenantId,
    tenantKey: input.tenantKey,
    userId: input.userId,
  });

  const templateOptions = templateAuthz.canView
    ? (await listPlatformCommunicationTemplates({ tenantId: input.tenantId, viewerUserId: input.userId }))
        .filter((t) => !t.savedAudienceUnavailable && t.kind === "CAMPAIGN" && (t.status === "ACTIVE" || t.status === "DRAFT"))
        .map((t) => ({ id: t.id, name: t.name }))
    : [];

  return {
    draftOnly: communicationIsDraftOnly(),
    tenantId: input.tenantId,
    tenantTimezone: resolveTenantEventTimezone(input.tenantTimezone),
    targetGroups: targetGroups.map((tg) => ({
      id: tg.id,
      name: tg.name,
      status: tg.status,
    })),
    canPlanSponsorCampaign: sponsorOptions.canPlanSponsorCampaign,
    sponsorOrganisations: sponsorOptions.organisations,
    templateOptions,
    canManageTemplates: templateAuthz.canManage,
    initialAudienceMode: "WHOLE_ORG" as const,
    initialSponsorMode: "ALL_ACTIVE" as const,
    initialSponsorOrganisationIds: [] as string[],
    initialSponsorContactIds: [] as string[],
  };
}
