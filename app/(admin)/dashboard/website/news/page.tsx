import NewsArticleCreateTrigger from "@/components/admin/news/NewsArticleCreateTrigger";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { NEWS_READ_PERMISSIONS, NEWS_WRITE_PERMISSIONS } from "@/lib/permissions/content-view-permissions";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { notFound } from "next/navigation";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { requireTenantContext } from "@/lib/tenants/active-tenant";
import NewsArticleList from "@/components/admin/news/NewsArticleList";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns/ListPagePattern";

export default async function NewsAdminPage() {
  const session = await requireAnyPermission([...NEWS_READ_PERMISSIONS]);
  const tenant = await requireTenantContext();
  const actor = session.user?.effectiveUserId ?? session.user?.id;
  if (!actor || session.user?.activeTenantId !== tenant.id) notFound();
  const rights = await getRequestEffectivePermissions(actor, tenant.id);
  const allowed = (key: string) => rights.platform.includes(key) || rights.tenant.includes(key);
  const readOnly = !NEWS_WRITE_PERMISSIONS.some(allowed);
  // The publish endpoint specifically requires news.manage. Permanent
  // deletion needs its own authority and must never use an operator's rights.
  const canPublish = allowed(PERMISSIONS.NEWS_MANAGE);
  const canDelete = !readOnly && actor === session.user.id &&
    await createEffectivePermissionResolver(prisma).hasTenantDeletionAuthority({
      userId: actor,
      permission: PERMISSIONS.NEWS_DELETE,
      tenantId: tenant.id,
    });

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Website"
        title="News"
        description={
          readOnly
            ? "Veröffentlichte Newsartikel ansehen."
            : canPublish ? "Newsartikel erstellen, prüfen, planen und veröffentlichen." : "Newsartikel erstellen und bearbeiten."
        }
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Website" },
          { label: "News" },
        ]}
        headerActions={
          readOnly ? undefined : (
            <NewsArticleCreateTrigger requiresReview={tenant.approvedDataOnly} />
          )
        }
      >
        <NewsArticleList key={JSON.stringify([tenant.id,actor,readOnly,canPublish,canDelete])}
          canPublish={canPublish} canDelete={canDelete} readOnly={readOnly} />
      </ListPagePattern>
    </PageShell>
  );
}
