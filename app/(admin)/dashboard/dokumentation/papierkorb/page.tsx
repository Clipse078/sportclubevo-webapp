import Link from "next/link";
import { redirect } from "next/navigation";
import { format, isValid } from "date-fns";
import { de } from "date-fns/locale";

import { TenantDocumentationArchivRestoreButton } from "@/components/admin/tenant-documentation/TenantDocumentationArchivRestoreButton";
import { TenantDocumentationUnauthorizedState } from "@/components/admin/tenant-documentation/TenantDocumentationUnauthorizedState";
import { TenantDocumentationWhiteSurface } from "@/components/admin/tenant-documentation/TenantDocumentationWhiteSurface";
import { PageShell } from "@/components/ui/page";
import {
  TENANT_DOCUMENTATION_LIST_PANEL_CLASS,
  TENANT_DOCUMENTATION_MANAGE_PAGE_CLASS,
  TENANT_DOCUMENTATION_MANAGE_ROUTE_ROOT_CLASS,
} from "@/lib/tenant-documentation/tenant-documentation-visual-styles";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { listTrashedDocumentationPages } from "@/lib/tenant-documentation/page-lifecycle-service";
import { resolveTenantDocumentationActor } from "@/lib/tenant-documentation/authorization";
import { resolveTenantDocumentationHubRouteAccess } from "@/lib/tenant-documentation/route-access";
import { findExistingDefaultSpace } from "@/lib/tenant-documentation/page-tree-service";
import { tenantDocumentationPagePath } from "@/lib/tenant-documentation/sce-tenant-documentation-handoff";

export default async function TenantDocumentationPapierkorbPage() {
  const access = await resolveTenantDocumentationHubRouteAccess();

  if (access.kind === "unauthenticated") {
    redirect("/login");
  }

  if (access.kind === "forbidden" || access.kind === "no_tenant_context") {
    return (
      <PageShell fullWidth>
        <TenantDocumentationUnauthorizedState reason={access.kind} />
      </PageShell>
    );
  }

  if (!access.permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_MANAGE)) {
    return (
      <PageShell fullWidth>
        <TenantDocumentationUnauthorizedState reason="forbidden" />
      </PageShell>
    );
  }

  const space = await findExistingDefaultSpace(access.tenantId);
  const pages = space
    ? await listTrashedDocumentationPages(
        await resolveTenantDocumentationActor({
          tenantId: access.tenantId,
          userId: access.actorUserId,
          permissionKeys: access.permissionKeys,
        }),
        space.id,
      )
    : [];

  return (
    <PageShell fullWidth>
      <TenantDocumentationWhiteSurface>
        <div className={TENANT_DOCUMENTATION_MANAGE_ROUTE_ROOT_CLASS}>
        <div className={TENANT_DOCUMENTATION_MANAGE_PAGE_CLASS}>
        <nav aria-label="Brotkrümelnavigation" className="mb-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <Link href="/dashboard/dokumentation" prefetch={false} className="inline-flex min-h-11 items-center rounded focus-visible:outline-2 focus-visible:outline-offset-2 hover:underline">
            Dokumentation
          </Link>
          <span aria-hidden="true">›</span>
          <span aria-current="page">Papierkorb</span>
        </nav>
        <h1 className="mb-4 text-2xl font-semibold text-slate-900">Papierkorb</h1>
        {pages.length === 0 ? (
          <p className="text-sm text-slate-600">Keine Seiten im Papierkorb.</p>
        ) : (
          <ul className={TENANT_DOCUMENTATION_LIST_PANEL_CLASS}>
            {pages.map((page) => (
              <li key={page.id} className="flex min-w-0 flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <Link
                    href={tenantDocumentationPagePath(page.id)}
                    className="inline-flex min-h-11 items-center rounded font-medium text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {page.title}
                  </Link>
                  <p className="text-xs text-slate-600">
                    {page.spaceTitle}
                    {isValid(new Date(page.trashedAt))
                      ? ` · Gelöscht am ${format(new Date(page.trashedAt), "d. MMM yyyy", { locale: de })}`
                      : ""}
                  </p>
                </div>
                <TenantDocumentationArchivRestoreButton pageId={page.id} pageTitle={page.title} source="trash" />
              </li>
            ))}
          </ul>
        )}
        </div>
        </div>
      </TenantDocumentationWhiteSurface>
    </PageShell>
  );
}
