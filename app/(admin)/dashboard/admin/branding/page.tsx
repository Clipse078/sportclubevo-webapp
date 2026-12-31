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
// The sport profile uses tenant club administration. Other branding/upload controls retain their existing platform-only authorization.

export default async function BrandingPage() {
  const session = await requireAnyPermission([PERMISSIONS.USERS_MANAGE_MEMBERSHIPS, PERMISSIONS.USERS_MANAGE]);
  const ctx = await getActiveTenant();
  if (!ctx) notFound();
  const actor = ownSportProfileActor(session.user);
  const rights = await getRequestEffectivePermissions(session.user.id, ctx.id);
  const tenantPermissions = actor?.tenantId === ctx.id ? rights.tenant : [];
  const canManageSportProfile = tenantPermissions.includes(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS);
  const canManageBranding = rights.platform.includes(PERMISSIONS.USERS_MANAGE);
  if (!canManageSportProfile && !canManageBranding) notFound();

  return (
    <PageShell>
      <FormPagePattern
        eyebrow="Admin"
        title="Darstellung"
        description={canManageBranding ? (canManageSportProfile ? "Logo, Vereinsfarben und Sportdarstellung konfigurieren." : "Logo und Vereinsfarben konfigurieren.") : "Sportdarstellung und Team-Vorlagen konfigurieren."}
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Admin", href: "/dashboard/admin" },
          { label: "Darstellung" },
        ]}
      >
        <div className="space-y-5">
          {canManageBranding && <BrandingSettingsForm
            tenantName={ctx.name}
            defaultValues={{
              logoUrl: ctx.logoUrl,
              primaryColor: ctx.primaryColor,
              secondaryColor: ctx.secondaryColor,
            }}
          />}
          {canManageSportProfile && (
            <SportProfileSettingsForm key={JSON.stringify([ctx.id, ctx.sportCategory])} initialSport={ctx.sportCategory} canRegisterTeam={tenantPermissions.includes(PERMISSIONS.TEAMS_MANAGE)} />
          )}
        </div>
      </FormPagePattern>
    </PageShell>
  );
}
