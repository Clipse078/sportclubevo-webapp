import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { TENANT_ROLES_VIEW, canSeeRoleMemberIdentities } from "@/lib/roles/access";
import { getEligibleTenantMembers } from "@/lib/roles/tenant-queries";
import EffectiveAccessViewer from "@/components/admin/roles/EffectiveAccessViewer";
import { EmptyState } from "@/components/ui/page";

export default async function TenantEffectiveAccessPage() {
  const tenantId = await requireActiveTenantId();
  const session = await requireAnyPermission(TENANT_ROLES_VIEW, tenantId);
  const rights = await getRequestEffectivePermissions(session.user.effectiveUserId ?? session.user.id, tenantId);
  if (!canSeeRoleMemberIdentities(rights.tenant)) {
    return (
      <EmptyState
        icon={<ProductDomainSceIcon name="roles-access" size={48} />}
        heading="Personendetails nicht freigegeben"
        description="Für die Prüfung des effektiven Zugriffs einzelner Personen ist eine zusätzliche Berechtigung erforderlich."
      />
    );
  }

  const members = await getEligibleTenantMembers(tenantId);

  if (members.length === 0) {
    return (
      <div className="sce-detail-section">
        <div className="sce-detail-section-body">
          <EmptyState
            icon={<ProductDomainSceIcon name="people" size={48} />}
            heading="Keine aktiven Mitglieder"
            description="Es gibt derzeit keine aktiven Mitgliedschaften in diesem Mandanten."
          />
        </div>
      </div>
    );
  }

  return (
    <EffectiveAccessViewer
      members={members.map((m) => ({
        userId: m.userId,
        firstName: m.firstName,
        lastName: m.lastName,
        email: m.email,
      }))}
    />
  );
}
