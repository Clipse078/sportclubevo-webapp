import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import VorlageManagementForm from "@/components/admin/communication/vorlagen/VorlageManagementForm";
import VorlageArchiveActions from "@/components/admin/communication/vorlagen/VorlageArchiveActions";
import VorlageDetailActions from "@/components/admin/communication/vorlagen/VorlageDetailActions";
import VorlageUsagePanel from "@/components/admin/communication/vorlagen/VorlageUsagePanel";
import { CommunicationContentSurface } from "@/components/admin/communication/shared/CommunicationContentSurface";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { PageShell } from "@/components/ui/page";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PLATFORM_TEMPLATE_VIEW_ROUTE_PERMISSIONS } from "@/lib/communication/templates/route-access";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getRequestCommunicationWorkspaceAccess } from "@/lib/communication/request-workspace-access";
import { resolvePlatformTemplateAuthorization } from "@/lib/communication/templates/platform-template-authorization";
import { getVorlageForManagement } from "@/lib/communication/templates/template-management-service";
import { getTemplateUsageSummary } from "@/lib/communication/templates/template-usage-references";
import { listZielgruppenForManagement } from "@/lib/communication/zielgruppen/management-service";
import { loadCampaignSponsorOptions } from "@/lib/communication/campaign/campaign-sponsor-options";
import {
  formatVorlagenListTimestamp,
  formatVorlageChannelDefaults,
  vorlageApplicabilityLabel,
  vorlageKindLabel,
  vorlageStatusLabel,
  vorlageStatusTone,
  VORLAGEN_EDIT_FUTURE_NOTICE,
} from "@/lib/communication/templates/vorlagen-display";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ edit?: string }>;
};

export default async function VorlageDetailPage({ params, searchParams }: PageProps) {
  const session = await requireAnyPermission(PLATFORM_TEMPLATE_VIEW_ROUTE_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();
  const { id } = await params;
  const sp = (await searchParams) ?? {};
  const forceEdit = sp.edit === "1";

  const authz = await resolvePlatformTemplateAuthorization({
    tenantId: tenant.id,
    tenantKey: tenant.key,
    userId: session.user.id,
  });
  if (!authz.canView) notFound();

  const template = await getVorlageForManagement({ tenantId: tenant.id, templateId: id, viewerUserId: session.user.id }).catch(() => null);
  if (!template) notFound();

  const workspace = await getRequestCommunicationWorkspaceAccess(session.user.id, tenant.id, tenant.key);
  const canSend = template.kind==="CAMPAIGN" ? workspace?.access.kampagnenSend : workspace?.access.mitteilungenSend;
  const canEdit=authz.canManage && !template.audienceReviewRequired && template.status!=="ARCHIVED";
  const canUse=!!canSend && !!template.audienceSpec && !template.savedAudienceUnavailable && !template.audienceReviewRequired;

  const targetGroups = canEdit ? await listZielgruppenForManagement({
    tenantId: tenant.id,
    statusFilter: "ALL",
  }) : [];

  const sponsorOptions = canEdit
    ? await loadCampaignSponsorOptions({ tenantId: tenant.id, tenantKey: tenant.key, userId: session.user.id })
    : { canPlanSponsorCampaign: false, organisations: [] };

  const usage = await getTemplateUsageSummary({tenantId: tenant.id, tenantKey: tenant.key, userId: session.user.id}, id);
  const showEditor = forceEdit && canEdit;

  return (
    <PageShell>
      <SceWorkspaceChrome
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation", href: "/dashboard/communication" },
          { label: "Vorlagen", href: "/dashboard/communication/vorlagen" },
          { label: template.name },
        ]}
        header={{
          eyebrow: "Kommunikation",
          title: template.name,
          description: template.description ?? vorlageApplicabilityLabel(template.kind),
          primaryAction: (
            <Link
              href="/dashboard/communication/vorlagen"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Zurück
            </Link>
          ),
        }}
      >
      <CommunicationContentSurface>
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <AdminStatusPill
            label={vorlageStatusLabel(template.status)}
            tone={vorlageStatusTone(template.status)}
          />
          <span className="text-sm text-[var(--text-2)]">
            Geeignet für: {vorlageApplicabilityLabel(template.kind)}
          </span>
        </div>

        <div className="mb-8">
          <VorlageDetailActions
            templateId={template.id}
            canManage={authz.canManage && !template.audienceReviewRequired && !template.savedAudienceUnavailable}
            canUse={canUse}
            status={template.status}
          />
        </div>

        {template.audienceReviewRequired ? <p role="status" className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-sm">Gespeicherte Zielgruppe prüfen. Diese Vorlage ist schreibgeschützt und kann archiviert werden.</p> : template.savedAudienceUnavailable ? <p role="status" className="mb-4 text-sm text-[var(--text-2)]">Die gespeicherte Zielgruppe ist nicht aktiv. Bitte vor der Verwendung ändern.</p> : !template.audienceSpec && template.status!=="ARCHIVED" ? <p className="mb-4 text-sm text-[var(--text-2)]">Diese Textvorlage im Mitteilungs- oder Kampagneneditor auswählen und dort eine Zielgruppe festlegen.</p> : null}
        {showEditor ? (
          <VorlageManagementForm
            mode="edit"
            templateId={template.id}
            tenantId={tenant.id}
            canManage={authz.canManage}
            startEditing
            targetGroups={targetGroups.map((tg) => ({
              id: tg.id,
              name: tg.name,
              status: tg.status,
            }))}
            sponsorOrganisations={sponsorOptions.organisations}
            canPlanSponsorCampaign={sponsorOptions.canPlanSponsorCampaign}
            defaultValues={{
              name: template.name,
              description: template.description ?? "",
              kind: template.kind,
              status: template.status,
              internalName: template.internalName ?? "",
              subject: template.subject ?? "",
              bodyText: template.bodyText,
              audienceSpec: template.audienceSpec,
              orchestration: template.orchestration,
            }}
          />
        ) : (
          <div className="space-y-8">
            {!showEditor && canEdit ? (
              <VorlageManagementForm
                mode="edit"
                templateId={template.id}
                canManage={authz.canManage}
                startEditing={false}
                targetGroups={targetGroups.map((tg) => ({
                  id: tg.id,
                  name: tg.name,
                  status: tg.status,
                }))}
                sponsorOrganisations={sponsorOptions.organisations}
                canPlanSponsorCampaign={sponsorOptions.canPlanSponsorCampaign}
                defaultValues={{
                  name: template.name,
                  description: template.description ?? "",
                  kind: template.kind,
                  status: template.status,
                  internalName: template.internalName ?? "",
                  subject: template.subject ?? "",
                  bodyText: template.bodyText,
                  audienceSpec: template.audienceSpec,
                  orchestration: template.orchestration,
                }}
              />
            ) : null}

            <section aria-labelledby="vl-detail-content">
              <h2 id="vl-detail-content" className="text-base font-semibold">
                Inhalt
              </h2>
              <p className="mt-2 text-sm text-[var(--text-2)]">{VORLAGEN_EDIT_FUTURE_NOTICE}</p>
              <dl className="mt-4 grid gap-4 text-sm md:grid-cols-2">
                <div>
                  <dt className="text-[var(--muted)]">Typ</dt>
                  <dd>{vorlageKindLabel(template.kind)}</dd>
                </div>
                {template.internalName ? (
                  <div>
                    <dt className="text-[var(--muted)]">Interner Name</dt>
                    <dd>{template.internalName}</dd>
                  </div>
                ) : null}
                {template.subject ? (
                  <div className="md:col-span-2">
                    <dt className="text-[var(--muted)]">Betreff</dt>
                    <dd>{template.subject}</dd>
                  </div>
                ) : null}
                <div className="md:col-span-2">
                  <dt className="text-[var(--muted)]">Nachricht</dt>
                  <dd className="whitespace-pre-wrap">{template.bodyText}</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Zielgruppe (Default)</dt>
                  <dd>{template.audienceSummary ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Kanäle (Default)</dt>
                  <dd>{formatVorlageChannelDefaults(template.orchestration)}</dd>
                </div>
              </dl>
            </section>

            <section aria-labelledby="vl-detail-meta">
              <h2 id="vl-detail-meta" className="text-base font-semibold">
                Metadaten
              </h2>
              <dl className="mt-4 grid gap-3 text-sm md:grid-cols-2">
                <div>
                  <dt className="text-[var(--muted)]">Zuletzt geändert</dt>
                  <dd>{formatVorlagenListTimestamp(template.updatedAt)}</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Erstellt</dt>
                  <dd>{formatVorlagenListTimestamp(template.createdAt)}</dd>
                </div>
                {template.creatorDisplayName ? (
                  <div>
                    <dt className="text-[var(--muted)]">Erstellt von</dt>
                    <dd>{template.creatorDisplayName}</dd>
                  </div>
                ) : null}
              </dl>
            </section>

            <VorlageUsagePanel usage={usage} />

            <div className="flex flex-wrap gap-3 border-t border-[var(--border)] pt-6">
              <VorlageArchiveActions
                templateId={template.id}
                status={template.status}
                canManage={authz.canManage}
              />
            </div>
          </div>
        )}
      </CommunicationContentSurface>
      </SceWorkspaceChrome>
    </PageShell>
  );
}
