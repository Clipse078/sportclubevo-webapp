import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getOrgUnitById, getOrgUnits } from "@/lib/org/queries";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { prisma } from "@/lib/db/prisma";
import { orgMutationIdentity } from "@/lib/org/hierarchy-mutations";
import { listMembershipCategories, MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "@/lib/people/membership-category-service";
import OrgUnitForm from "@/components/admin/org/OrgUnitForm";
import OrgUnitRecordTabs from "@/components/admin/org/OrgUnitRecordTabs";
import { PageShell } from "@/components/ui/page";
import { FormPagePattern } from "@/components/ui/patterns";

// RPERM-04: tenant resolved via the single tenant-context helper (session.activeTenantId,
// derived from TenantMembership — never the legacy User.tenantId column).

type PageProps = { params: Promise<{ id: string }> };

export default async function EditOrgUnitPage({ params }: PageProps) {
  const session = await requireAnyPermission([PERMISSIONS.ORG_MANAGE]);

  const { id } = await params;
  const tenant = await getActiveTenant();
  if (!tenant) notFound();

  const [unit, parentOptions, categoryEditor] = await Promise.all([
    getOrgUnitById(id, tenant.id),
    getOrgUnits(tenant.id),
    orgMutationIdentity(prisma, tenant, session.user, MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS),
  ]);

  if (!unit) notFound();
  if (unit.tenantId !== tenant.id) notFound();

  const membershipCategoryOptions = categoryEditor
    ? (await listMembershipCategories(tenant.id))
        .filter(category => !category.archivedAt || category.id === unit.defaultMembershipCategoryId)
        .map(({ id, name, archivedAt }) => ({ id, name, archived: archivedAt !== null }))
    : undefined;

  return (
    <PageShell fullWidth>
      <FormPagePattern
        eyebrow="Organisation"
        title={`${unit.name} bearbeiten`}
        description="Passe Stammdaten der Organisationseinheit an. Der Key bleibt unveränderlich."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Organisation", href: "/dashboard/org-units" },
          { label: unit.name, href: `/dashboard/org-units/${unit.id}` },
          { label: "Bearbeiten" },
        ]}
        contextTabs={<OrgUnitRecordTabs orgUnitId={unit.id} />}
        cancelAction={
          <Link href={`/dashboard/org-units/${unit.id}`} className="fca-button-secondary">
            <ArrowLeft className="h-4 w-4" />
            Zurück
          </Link>
        }
      >
      <OrgUnitForm
        mode="edit"
        orgUnitId={unit.id}
        parentOptions={parentOptions}
        membershipCategoryOptions={membershipCategoryOptions}
        defaultValues={{
          name: unit.name,
          key: unit.key,
          type: unit.type,
          parentId: unit.parentId ?? "",
          description: unit.description ?? "",
          sortOrder: unit.sortOrder,
          status: unit.status,
          defaultMembershipCategoryId: unit.defaultMembershipCategoryId,
        }}
      />
      </FormPagePattern>
    </PageShell>
  );
}
