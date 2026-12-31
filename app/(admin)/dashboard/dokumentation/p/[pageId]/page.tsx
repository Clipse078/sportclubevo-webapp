import { KnowledgeWorkspaceNav } from "@/components/admin/knowledge/KnowledgeWorkspaceNav";
import { TenantDocumentationAccessLevel } from "@prisma/client";
import { notFound, redirect } from "next/navigation";
import { format, isValid } from "date-fns";
import { de } from "date-fns/locale";

import { TenantDocumentationUnauthorizedState } from "@/components/admin/tenant-documentation/TenantDocumentationUnauthorizedState";
import { TenantDocumentationWhiteSurface } from "@/components/admin/tenant-documentation/TenantDocumentationWhiteSurface";
import { TenantDocumentationWorkspaceClient } from "@/components/admin/tenant-documentation/TenantDocumentationWorkspaceClient";
import { PageShell } from "@/components/ui/page";

/** DS2-07G static audit: DetailPagePattern-equivalent chrome lives in TenantDocumentationWorkspaceClient. */
import { isRichTextValue } from "@/lib/cms/rich-text";
import { enrichTipTapMentionLabels } from "@/lib/collaboration/mentions/enrich-mention-labels";
import { richTextDocumentToHtmlWithMentions } from "@/lib/collaboration/mentions/render-inline-mentions-html";
import { prisma } from "@/lib/db/prisma";
import {
  accessLevelPermits,
  resolveTenantDocumentationActor,
  resolveEffectivePageAccess,
} from "@/lib/tenant-documentation/authorization";
import { loadPageAccessContext } from "@/lib/tenant-documentation/page-access-service";
import { deriveTenantDocumentationPageLifecycle } from "@/lib/tenant-documentation/page-lifecycle";
import {
  actorCanDiscoverPage,
  loadPageLifecycleState,
} from "@/lib/tenant-documentation/page-visibility-service";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import {
  resolvePublishAudienceView,
  publishAudienceToLabel,
} from "@/lib/tenant-documentation/publish-audience";
import { resolveTenantDocumentationHubRouteAccess } from "@/lib/tenant-documentation/route-access";

type PageProps = { params: Promise<{ pageId: string }>; searchParams?: Promise<{ edit?: string | string[] }> };

export default async function TenantDocumentationPage({ params, searchParams }: PageProps) {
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

  const { pageId } = await params;
  const tenantId = access.tenantId;
  const actorUserId = access.actorUserId;

  const page = await prisma.tenantDocumentationPage.findFirst({
    where: { id: pageId, tenantId },
    include: {
      space: true,
      publishedVersion: true,
      parent: { select: { title: true } },
    },
  });
  if (!page) notFound();

  const permissionKeys = access.permissionKeys;
  const actor = await resolveTenantDocumentationActor({
    tenantId,
    userId: actorUserId,
    permissionKeys,
  });

  if (!(await actorCanDiscoverPage(actor, pageId))) {
    notFound();
  }

  const context = await loadPageAccessContext(pageId, tenantId);
  if (!context) notFound();
  const pageAccess = resolveEffectivePageAccess(actor, context);
  const spaceAccess = resolveEffectivePageAccess(actor, {
    spaceGrants: context.spaceGrants, pageGrants: [], spaceHasExplicitGrants: context.spaceHasExplicitGrants,
  });
  const canViewSpace = accessLevelPermits(spaceAccess,TenantDocumentationAccessLevel.VIEW);
  const canEdit = permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_EDIT) && accessLevelPermits(pageAccess,TenantDocumentationAccessLevel.EDIT);
  const canPublish = permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_PUBLISH) && accessLevelPermits(pageAccess,TenantDocumentationAccessLevel.PUBLISH);
  const canCreatePages = permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_EDIT) && accessLevelPermits(spaceAccess,TenantDocumentationAccessLevel.EDIT);
  const spaceTitle = canViewSpace ? page.space.title : "Dokumentation";
  const canViewParent = page.parentId && await actorCanDiscoverPage(actor, page.parentId);
  const visibility = await resolvePublishAudienceView(pageId, tenantId);

  const publishedRaw = page.publishedVersion?.contentJson;
  const publishedEnriched = publishedRaw
    ? await enrichTipTapMentionLabels(tenantId, publishedRaw)
    : null;
  const publishedContent = isRichTextValue(publishedEnriched)
    ? publishedEnriched
    : isRichTextValue(publishedRaw)
      ? publishedRaw
      : null;

  const publishedAt = page.publishedVersion?.publishedAt;
  const publishedMeta =
    page.publishedVersion && publishedAt && isValid(publishedAt)
      ? `Version ${page.publishedVersion.versionNumber} • Veröffentlicht am ${format(
          publishedAt,
          "d. MMM yyyy, HH:mm",
          { locale: de },
        )}`
      : page.publishedVersion
        ? `Version ${page.publishedVersion.versionNumber}`
        : null;

  const breadcrumb = [spaceTitle, canViewParent ? page.parent?.title : null].filter(Boolean) as string[];

  const user = await prisma.user.findUnique({
    where: { id: actorUserId },
    select: { firstName: true, lastName: true, email: true },
  });
  const displayName =
    `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim() ||
    user?.email ||
    "Editor";

  const lifecycleState =
    (await loadPageLifecycleState(page.id, tenantId)) ??
    deriveTenantDocumentationPageLifecycle({
      archivedAt: null,
      trashedAt: null,
    });

  const canManage =
    access.permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_MANAGE) &&
    accessLevelPermits(pageAccess, TenantDocumentationAccessLevel.MANAGE);

  const knowledgeNav = await KnowledgeWorkspaceNav({ active: "documentation", permissionKeys });
  return (
    <PageShell fullWidth>
      <TenantDocumentationWhiteSurface>
        {knowledgeNav && <div className="mb-4">{knowledgeNav}</div>}
        <TenantDocumentationWorkspaceClient
        pageId={page.id}
        spaceId={page.spaceId}
        pageTitle={page.title}
        spaceTitle={spaceTitle}
        breadcrumb={breadcrumb}
        lifecycleState={lifecycleState}
        canManage={canManage}
        canCreatePages={canCreatePages}
        visibilitySummary={{
          inheritedLabel: publishAudienceToLabel(visibility.inherited),
          effectiveLabel: publishAudienceToLabel(visibility.effective),
          hasExplicit: visibility.explicit !== null,
        }}
        publishedHtml={
          publishedContent ? richTextDocumentToHtmlWithMentions(publishedContent) : null
        }
        publishedMeta={publishedMeta}
        publishedContent={publishedContent}
        initialEdit={(await searchParams)?.edit === "1" && page.publishedVersionId === null && lifecycleState === "ACTIVE" && canEdit}
        canEdit={canEdit}
        canPublish={canPublish}
        displayName={displayName}
        />
      </TenantDocumentationWhiteSurface>
    </PageShell>
  );
}
