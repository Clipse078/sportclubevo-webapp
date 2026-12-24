import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PUBLISHING_READ_PERMISSIONS } from "@/lib/permissions/content-view-permissions";
import { redirect } from "next/navigation";
import { publishingAccess } from "@/lib/publishing/overview-access";
import PublishingCenter from "@/components/admin/publishing/PublishingCenter";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { WebsiteWorkspaceTabs } from "@/components/admin/cms/WebsiteWorkspaceTabs";

export default async function PublishingCenterPage() {
  const session = await requireAnyPermission([...PUBLISHING_READ_PERMISSIONS]);
  const access = session && await publishingAccess(session);
  if (!access) redirect("/dashboard");
  const { canManagePages: canCreatePage, readOnly } = access;

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Website"
        title="Veröffentlichungen"
        description={
          readOnly
            ? "Nur veröffentlichte Inhalte · Lesezugriff"
            : "Inhalte prüfen, freigeben, planen und veröffentlichen."
        }
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Website", href: "/dashboard/website" },
          { label: "Veröffentlichungen" },
        ]}
        contextTabs={<WebsiteWorkspaceTabs />}
        headerActions={
          !readOnly ? (
            <>
              <Link href="/dashboard/website/news/new" className="fca-button-secondary min-h-11 max-w-full whitespace-normal text-center text-sm">
                <Plus className="h-4 w-4" />
                Neue News
              </Link>
              {canCreatePage ? (
                <Link href="/dashboard/website/pages/new" className="fca-button-primary min-h-11 max-w-full whitespace-normal text-center text-sm">
                  <Plus className="h-4 w-4" />
                  Neue Seite
                </Link>
              ) : null}
            </>
          ) : undefined
        }
      >
        <PublishingCenter key={access.tenantId} readOnly={readOnly} canReadNews={access.canReadNews} canReadPages={access.canReadPages} />
      </ListPagePattern>
    </PageShell>
  );
}
