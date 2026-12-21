/**
 * /dashboard/website/editorial
 *
 * Editorial Center — CMS V2 Slice 10.
 *
 * Operational command center for CMS editors.
 * Provides an overview of all editorial activity:
 *   - KPI cards (drafts, in review, scheduled, published, archived)
 *   - Unified review queue (homepage sections + page sections + pages)
 *   - Publishing calendar (upcoming scheduled content)
 *   - Content health checks
 *   - Editorial activity feed (from AuditLog)
 *   - Scheduled publications view
 *   - Draft overview
 *   - Recently changed content
 *
 * This page is NOT a second CMS system. It is an operational view over
 * the existing CMS data built on Slice 9 infrastructure.
 *
 * All business logic, publishing, and workflow actions remain in
 * the dedicated specialized pages (publishing, review, builder).
 */

import Link from "next/link";
import { DashboardSceIcon } from "@/components/icons/domain-sce-icon-components";
import {
  ArrowLeft } from "lucide-react";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { CMS_ROUTES } from "@/lib/cms/routes";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { WebsiteWorkspaceTabs } from "@/components/admin/cms/WebsiteWorkspaceTabs";
import EditorialDashboard from "@/components/admin/editorial/EditorialDashboard";

export default async function EditorialCenterPage() {
  await requireAnyPermission([PERMISSIONS.WEBSITE_MANAGE]);

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Website"
        title="Redaktion"
        description="Operativer Überblick für CMS-Redakteure: Prüfqueue, Veröffentlichungsplan, Entwürfe, Aktivität und inhaltliche Hinweise."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Website", href: CMS_ROUTES.overview },
          { label: "Redaktion" },
        ]}
        contextTabs={<WebsiteWorkspaceTabs />}
        headerActions={
          <>
            <Link href={CMS_ROUTES.review} className="fca-button-secondary min-h-11 max-w-full whitespace-normal text-center text-sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              Freigabe-Queue
            </Link>
            <Link href={CMS_ROUTES.publishing} className="fca-button-secondary min-h-11 max-w-full whitespace-normal text-center text-sm">
              <DashboardSceIcon className="h-3.5 w-3.5" />
              Veröffentlichungen
            </Link>
          </>
        }
      >
        <EditorialDashboard />
      </ListPagePattern>
    </PageShell>
  );
}
