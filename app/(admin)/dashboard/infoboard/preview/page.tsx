import { notFound } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { sessionCanWriteInfoboard } from "@/lib/permissions/content-view-access";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { INFOBOARD_READ_PERMISSIONS } from "@/lib/permissions/content-view-permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

import { StudioWorkspace } from "@/components/infoboard/preview/StudioWorkspace";

export default async function InfoboardPreviewPage({ searchParams }: PageProps) {
  const session = await requireAnyPermission([...INFOBOARD_READ_PERMISSIONS]);
  const canManageStudio = sessionCanWriteInfoboard(session);
  const tenant = await getActiveTenant();
  if (!tenant?.timezone) notFound();

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Infoboard"
        title="Infoboard Studio"
        description="Prüfe die Anzeigen für einen gemeinsamen Zeitpunkt."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Infoboards", href: "/dashboard/infoboard" },
          { label: "Infoboard Studio" },
        ]}
      >
        <StudioWorkspace searchParams={searchParams} tenant={{ ...tenant, timezone: tenant.timezone }} canManageStudio={canManageStudio} />
      </ListPagePattern>
    </PageShell>
  );
}
