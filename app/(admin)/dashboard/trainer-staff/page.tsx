import { FutureModulePageContent } from "@/components/admin/future-modules/FutureModulePageContent";
import { Badge } from "@/components/ui/Badge";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { TRAINER_STAFF_CAPABILITIES } from "@/lib/nav/future-modules";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";

export const dynamic = "force-dynamic";

export default async function TrainerStaffPage() {
  await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS);

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Trainer & Staff"
        title="Trainer & Staff"
        description="Geplant sind Übersichten zu Qualifikationen, Zuständigkeiten und Verfügbarkeit."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Trainer & Staff" },
        ]}
        headerBadge={<Badge variant="warning">In Vorbereitung</Badge>}
      >
        <FutureModulePageContent
          sceIcon="coach"
          capabilities={TRAINER_STAFF_CAPABILITIES}
          footerNote="Trainer- und Staffprofile können hier noch nicht bearbeitet werden."
        />
      </ListPagePattern>
    </PageShell>
  );
}
