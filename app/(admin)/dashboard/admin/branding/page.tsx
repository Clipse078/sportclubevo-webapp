import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { ownSportProfileActor } from "@/lib/tenant-runtime/sport-profile";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import SportProfileSettingsForm from "@/components/admin/branding/SportProfileSettingsForm";
import BrandingSettingsForm from "@/components/admin/branding/BrandingSettingsForm";
import { PageShell } from "@/components/ui/page";
import { FormPagePattern } from "@/components/ui/patterns";

// Branding management for the authenticated user's own tenant.
// Tenant resolved through the single tenant-context helper (RPERM-04) — no URL slug required.
// Permission: USERS_MANAGE (club admin level) — no TENANTS_MANAGE needed.

export default async function BrandingPage() {
  const session = await requireAnyPermission([PERMISSIONS.USERS_MANAGE]);
  const ctx = await getActiveTenant();
  if (!ctx) notFound();
  const actor = ownSportProfileActor(session.user);
  const tenantPermissions = actor?.tenantId === ctx.id ? (await getRequestEffectivePermissions(actor.userId, actor.tenantId)).tenant : [];
  const canManageSportProfile = tenantPermissions.includes(PERMISSIONS.USERS_MANAGE);

  return (
    <PageShell>
      <FormPagePattern
        eyebrow="Admin"
        title="Darstellung"
        description={canManageSportProfile ? "Logo, Vereinsfarben und Sportdarstellung konfigurieren." : "Logo und Vereinsfarben konfigurieren."}
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Admin", href: "/dashboard/admin" },
          { label: "Darstellung" },
        ]}
      >
        <div className="space-y-5">
          <BrandingSettingsForm
            tenantName={ctx.name}
            defaultValues={{
              logoUrl: ctx.logoUrl,
              primaryColor: ctx.primaryColor,
              secondaryColor: ctx.secondaryColor,
            }}
          />
          {canManageSportProfile && (
            <SportProfileSettingsForm key={JSON.stringify([ctx.id, ctx.sportCategory])} initialSport={ctx.sportCategory} canRegisterTeam={tenantPermissions.includes(PERMISSIONS.TEAMS_MANAGE)} />
          )}
        </div>
      </FormPagePattern>
    </PageShell>
  );
}
