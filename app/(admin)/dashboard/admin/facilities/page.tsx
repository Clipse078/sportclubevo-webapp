import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { hasPermission } from "@/lib/permissions/has-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { knownTenantSport } from "@/lib/tenant-runtime/sport-profile";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";
import { diagnoseTenantFacilityIntegrity } from "@/lib/facilities/facility-integrity-diagnosis";
import FacilitiesAdminPanel from "@/components/admin/facilities/FacilitiesAdminPanel";
import { FacilityIntegrityAlerts } from "@/components/admin/facilities/FacilityIntegrityAlerts";
import FacilitiesOperationalSettingsPanel from "@/components/admin/facilities/FacilitiesOperationalSettingsPanel";
import { getTenantDressingRoomOccupancyPresets } from "@/lib/dressing-room-occupancy/tenant-preset-service";
import { getTenantOperationalDurationPolicy } from "@/lib/operational/tenant-operational-duration-policy-service";
import { PageShell } from "@/components/ui/page";
import { SceInformationSurface } from "@/components/sce/information";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";

export default async function FacilitiesPage() {
  const session = await requireAnyPermission([
    PERMISSIONS.FACILITIES_VIEW,
    PERMISSIONS.FACILITIES_MANAGE,
  ]);

  const tenantId = session.user?.activeTenantId;
  if (!tenantId) notFound();

  const canManage = hasPermission(session, PERMISSIONS.FACILITIES_MANAGE);
  const canDelete = hasPermission(session, PERMISSIONS.FACILITIES_DELETE);

  const [facilities, dressingRoomPresets, operationalDurationPolicy, tenant] = await Promise.all([
    getFacilitiesForTenant(tenantId).catch(() => []),
    getTenantDressingRoomOccupancyPresets(tenantId),
    getTenantOperationalDurationPolicy(tenantId),
    getActiveTenant(),
  ]);
  const sportProfile = knownTenantSport(tenant?.id === tenantId ? tenant.sportCategory : null);

  const integrityFindings = diagnoseTenantFacilityIntegrity(
    facilities.map((f) => ({
      id: f.id,
      name: f.name,
      type: f.type,
      status: f.status,
      resources: f.resources.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        type: r.type,
        status: r.status,
      })),
    })),
  );

  return (
    <PageShell widthMode="operational" className="mx-auto w-full max-w-[1440px]">
      <SceWorkspaceChrome
        density="dense"
        breadcrumbs={[
          { label: "Administration", href: "/dashboard/admin" },
          { label: "Anlagen & Ressourcen" },
        ]}
        header={{
          eyebrow: "Administration",
          title: "Anlagen & Ressourcen",
          description:
            "Sportanlagen, buchbare Ressourcen und Betriebszeiten.",
        }}
      >
        <SceInformationSurface variant="flat" testId="facilities-admin-surface">
          <div className="space-y-5">
            <FacilityIntegrityAlerts findings={integrityFindings} />

            <FacilitiesAdminPanel
              initialFacilities={facilities}
              canManage={canManage}
              canDelete={canDelete}
              tenantId={tenantId}
              sportProfile={sportProfile}
            />
            <details className="rounded-xl border border-[var(--border)] p-4">
              <summary className="cursor-pointer font-semibold">Zeiten und Garderobenvorgaben</summary>
              <div className="mt-4">
            <FacilitiesOperationalSettingsPanel
              initialPolicy={operationalDurationPolicy}
              initialPresets={dressingRoomPresets}
              canManage={canManage}
            />
              </div>
            </details>
          </div>
        </SceInformationSurface>
      </SceWorkspaceChrome>
    </PageShell>
  );
}
