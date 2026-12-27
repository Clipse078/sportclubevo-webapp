import { communicationIsDraftOnly } from "@/lib/communication/acceptance-draft-policy";
import { notFound } from "next/navigation";
import CampaignComposer from "@/components/admin/communication/campaign/CampaignComposer";
import { CommunicationContentSurface } from "@/components/admin/communication/shared/CommunicationContentSurface";
import { FormPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS } from "@/lib/communication/club/route-access";
import { requireCampaignSend } from "@/lib/communication/campaign/campaign-authorization";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { listZielgruppenForManagement } from "@/lib/communication/zielgruppen/management-service";
import { loadCampaignSponsorOptions, validSponsorPreselection } from "@/lib/communication/campaign/campaign-sponsor-options";
import { resolvePlatformTemplateAuthorization } from "@/lib/communication/templates/platform-template-authorization";
import { listPlatformCommunicationTemplates } from "@/lib/communication/templates/platform-template-service";
import { resolveTenantEventTimezone } from "@/lib/events/tenant-local-datetime";

export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function NewCampaignPage({ searchParams }: PageProps) {
  const session = await requireAnyPermission(CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();

  await requireCampaignSend({
    tenantId: tenant.id,
    tenantKey: tenant.key,
    userId: session.user.id,
  });

  const params = await searchParams;
  const source = params.engagementSponsor;
  const fromDesk = source !== undefined;
  const direct = params.sponsorOrganisationId;
  const contactsRaw = params.sponsorContactId;
  const hasSponsorPreselect = fromDesk || direct !== undefined || contactsRaw !== undefined;
  const selected = Array.from(new Set(Array.isArray(source) ? source : source ? [source] : typeof direct === "string" ? [direct] : []));
  const sponsorContactIds = Array.from(new Set(Array.isArray(contactsRaw) ? contactsRaw : contactsRaw ? [contactsRaw] : []));
  const invalidId = (id: string) => !id.trim() || id.trim() !== id || id.length > 128;
  if (hasSponsorPreselect && (!selected.length || selected.length > 50 || sponsorContactIds.length > 50
      || selected.some(invalidId) || sponsorContactIds.some(invalidId)
      || Array.isArray(direct) || (fromDesk && (direct !== undefined || contactsRaw !== undefined))
      || (!fromDesk && typeof direct !== "string"))) notFound();

  const targetGroups = await listZielgruppenForManagement({
    tenantId: tenant.id,
    statusFilter: "ACTIVE",
  });

  const sponsorOptions = await loadCampaignSponsorOptions({
    tenantId: tenant.id, tenantKey: tenant.key, userId: session.user.id,
  }, hasSponsorPreselect ? selected : undefined);
  if (hasSponsorPreselect && !validSponsorPreselection(sponsorOptions, selected, sponsorContactIds)) notFound();

  const templateAuthz = await resolvePlatformTemplateAuthorization({
    tenantId: tenant.id,
    tenantKey: tenant.key,
    userId: session.user.id,
  });

  const templateOptions = templateAuthz.canView
    ? (await listPlatformCommunicationTemplates({ tenantId: tenant.id, viewerUserId: session.user.id }))
        .filter((t) => !t.savedAudienceUnavailable && t.kind === "CAMPAIGN" && (t.status === "ACTIVE" || t.status === "DRAFT"))
        .map((t) => ({ id: t.id, name: t.name }))
    : [];

  return (
    <PageShell>
      <FormPagePattern
        eyebrow="Kommunikation"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation", href: "/dashboard/communication" },
          { label: "Kampagnen", href: "/dashboard/communication/kampagnen" },
          { label: "Neu" },
        ]}
        title="Neue Kampagne"
        description="Planen Sie organisationsweite Kommunikation — Empfänger werden bei Veröffentlichung aufgelöst und eingefroren."
      >
        <CommunicationContentSurface>
        <CampaignComposer
          draftOnly={communicationIsDraftOnly()}
          tenantId={tenant.id}
          targetGroups={targetGroups.map((tg) => ({
            id: tg.id,
            name: tg.name,
            status: tg.status,
          }))}
          canPlanSponsorCampaign={sponsorOptions.canPlanSponsorCampaign}
          sponsorOrganisations={sponsorOptions.organisations}
          templateOptions={templateOptions}
          canManageTemplates={templateAuthz.canManage}
          initialAudienceMode={hasSponsorPreselect ? "SPONSORS" : "WHOLE_ORG"}
          initialSponsorMode={hasSponsorPreselect ? "SELECTED" : "ALL_ACTIVE"}
          initialSponsorOrganisationIds={sponsorContactIds.length ? [] : selected}
          initialSponsorContactIds={sponsorContactIds}
          tenantTimezone={resolveTenantEventTimezone(tenant.timezone)}
        />
        </CommunicationContentSurface>
      </FormPagePattern>
    </PageShell>
  );
}
