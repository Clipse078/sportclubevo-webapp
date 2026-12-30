import {
  TenantDocumentationAccessLevel,
  TenantDocumentationResourceType,
  TenantDocumentationDraftSaveStatus,
} from "@prisma/client";

import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { TenantDocumentationActorContext } from "@/lib/tenant-documentation/authorization";
import { accessLevelPermits, resolveEffectivePageAccess } from "@/lib/tenant-documentation/authorization";
import {
  loadPageAccessContext,
  resolvePageEffectiveAccess,
} from "@/lib/tenant-documentation/page-access-service";
import { actorCanDiscoverPage } from "@/lib/tenant-documentation/page-visibility-service";
import {
  createPublishAudienceMatcher,
  grantsToAudience,
  type TenantDocumentationPublishAudience,
  wouldMoveBroadenPublishAudience,
} from "@/lib/tenant-documentation/publish-audience";
import { TENANT_DOCUMENTATION_ACTIVE_PAGE_WHERE } from "@/lib/tenant-documentation/page-lifecycle";
import { documentationTemplateSections, type DocumentationPageTemplateId } from "@/lib/tenant-documentation/page-templates";
import { yjsStateFromTemplateSections, yjsStateToRichTextSnapshot } from "@/lib/tenant-documentation/yjs-document";

export type TenantDocumentationTreeNode = {
  id: string;
  title: string;
  slug: string;
  parentId: string | null;
  sortOrder: number;
  children: TenantDocumentationTreeNode[];
  canView: boolean;
};

export async function listAccessiblePageTree(
  actor: TenantDocumentationActorContext,
  spaceId: string,
): Promise<TenantDocumentationTreeNode[]> {
  return (await readAccessiblePageTree(actor, spaceId)).tree;
}

/** The tree and empty-space visibility use the same resource grant snapshot. */
export async function readAccessiblePageTree(
  actor: TenantDocumentationActorContext,
  spaceId: string,
): Promise<{ tree: TenantDocumentationTreeNode[]; canViewSpace: boolean }> {
  const tenantId = actor.identity.tenantId;
  const scope = { tenantId, spaceId, ...TENANT_DOCUMENTATION_ACTIVE_PAGE_WHERE };
  // Read page metadata and grants from the same snapshot, without one lookup per node.
  const [pages, grants] = await prisma.$transaction([
    prisma.tenantDocumentationPage.findMany({
      where: scope,
      orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }, { title: "asc" }],
      select: { id: true, title: true, slug: true, parentId: true, sortOrder: true, publishedVersionId: true },
    }),
    prisma.tenantDocumentationAccessGrant.findMany({
      where: {
        tenantId,
        OR: [
          { resourceType: TenantDocumentationResourceType.SPACE, spaceId },
          { resourceType: TenantDocumentationResourceType.PAGE, page: scope },
        ],
      },
    }),
  ], { isolationLevel: "RepeatableRead" });

  const spaceGrants = grants.filter(g => g.resourceType === TenantDocumentationResourceType.SPACE);
  const pageGrants = new Map<string, typeof grants>();
  for (const grant of grants) {
    if (grant.resourceType !== TenantDocumentationResourceType.PAGE || !grant.pageId) continue;
    const group = pageGrants.get(grant.pageId) ?? [];
    group.push(grant);
    pageGrants.set(grant.pageId, group);
  }

  const matches = createPublishAudienceMatcher(actor);
  const spaceAudience = grantsToAudience(spaceGrants) ?? { mode: "club" as const };
  const parents = new Map(pages.map(page => [page.id, page.parentId]));
  const audiences = new Map<string, TenantDocumentationPublishAudience>();
  for (const [id, group] of pageGrants) {
    const explicit = grantsToAudience(group);
    if (explicit) audiences.set(id, explicit);
  }

  function inheritedAudience(id: string) {
    const path = new Set<string>();
    let cursor: string | null = id;
    while (cursor !== null && !audiences.has(cursor)) {
      if (path.has(cursor)) return false;
      // For a parent outside the active tree, defer to the canonical direct read.
      if (!parents.has(cursor)) return null;
      path.add(cursor);
      cursor = parents.get(cursor)!;
    }
    const audience = cursor === null ? spaceAudience : audiences.get(cursor)!;
    for (const key of path) audiences.set(key, audience);
    return audience;
  }

  const nodes = new Map<string, TenantDocumentationTreeNode>();
  for (const { publishedVersionId, ...page } of pages) {
    let canView: boolean;
    if (publishedVersionId) {
      const audience = inheritedAudience(page.id);
      canView = audience === null
        ? await actorCanDiscoverPage(actor, page.id)
        : audience !== false && await matches(audience);
    } else {
      const effective = resolveEffectivePageAccess(actor, {
        spaceGrants,
        pageGrants: pageGrants.get(page.id) ?? [],
        spaceHasExplicitGrants: spaceGrants.length > 0,
      });
      canView = accessLevelPermits(effective, TenantDocumentationAccessLevel.VIEW);
    }
    nodes.set(page.id, { ...page, children: [], canView });
  }

  const roots: TenantDocumentationTreeNode[] = [];
  for (const node of nodes.values()) {
    if (!node.canView) continue;
    if (node.parentId && nodes.get(node.parentId)?.canView) {
      nodes.get(node.parentId)!.children.push(node);
    } else {
      // An explicitly accessible page may have a restricted ancestor. Never serialize the hidden parent ID.
      node.parentId = null;
      roots.push(node);
    }
  }

  const canViewSpace = accessLevelPermits(resolveEffectivePageAccess(actor, {
    spaceGrants, pageGrants: [], spaceHasExplicitGrants: spaceGrants.length > 0,
  }), TenantDocumentationAccessLevel.VIEW);
  return { tree: roots, canViewSpace };
}

export async function canCreateDocumentationPageInSpace(actor: TenantDocumentationActorContext, spaceId: string): Promise<boolean> {
  const spaceGrants = await prisma.tenantDocumentationAccessGrant.findMany({
    where: { tenantId: actor.identity.tenantId, resourceType: TenantDocumentationResourceType.SPACE, spaceId },
  });
  return accessLevelPermits(resolveEffectivePageAccess(actor, {
    spaceGrants, pageGrants: [], spaceHasExplicitGrants: spaceGrants.length > 0,
  }), TenantDocumentationAccessLevel.EDIT);
}

export async function createDocumentationPage(input: {
  actor: TenantDocumentationActorContext;
  actorUserId: string;
  spaceId: string;
  parentId: string | null;
  title: string;
  slug: string;
  templateId?: DocumentationPageTemplateId;
}) {
  const space = await prisma.tenantDocumentationSpace.findFirst({
    where: { id: input.spaceId, tenantId: input.actor.identity.tenantId },
  });
  if (!space) throw new Error("Space not found");
  if (!await canCreateDocumentationPageInSpace(input.actor,input.spaceId)) throw new Error("Forbidden");

  const siblingConflict = await prisma.tenantDocumentationPage.findFirst({
    where: {
      spaceId: input.spaceId,
      parentId: input.parentId,
      slug: input.slug,
    },
  });
  if (siblingConflict) {
    throw new Error("Slug conflict");
  }

  if (input.parentId) {
    const activeParent = await prisma.tenantDocumentationPage.findFirst({where:{id:input.parentId,tenantId:input.actor.identity.tenantId,spaceId:input.spaceId,...TENANT_DOCUMENTATION_ACTIVE_PAGE_WHERE},select:{id:true}});
    if (!activeParent) throw new Error("Parent not found");
    const parentCtx = await loadPageAccessContext(
      input.parentId,
      input.actor.identity.tenantId,
    );
    if (!parentCtx || parentCtx.page.spaceId !== input.spaceId) throw new Error("Parent not found");
    const effective = await resolvePageEffectiveAccess(input.actor, input.parentId);
    if (!accessLevelPermits(effective, TenantDocumentationAccessLevel.EDIT)) {
      throw new Error("Forbidden");
    }
  }

  const maxSort = await prisma.tenantDocumentationPage.aggregate({
    where: { spaceId: input.spaceId, parentId: input.parentId },
    _max: { sortOrder: true },
  });

  return prisma.$transaction(async (tx) => {
    const page = await tx.tenantDocumentationPage.create({
      data: {
        tenantId: input.actor.identity.tenantId,
        spaceId: input.spaceId,
        parentId: input.parentId,
        title: input.title,
        slug: input.slug,
        sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
      },
    });

    const initialState = yjsStateFromTemplateSections(documentationTemplateSections(input.templateId ?? "blank"));
    const contentJson = yjsStateToRichTextSnapshot(initialState);
    await tx.tenantDocumentationPageDraft.create({
      data: {
        pageId: page.id,
        tenantId: input.actor.identity.tenantId,
        contentJson,
        yjsState: Buffer.from(initialState),
        revision: BigInt(0),
        saveStatus: TenantDocumentationDraftSaveStatus.SAVED,
        updatedByUserId: input.actorUserId,
      },
    });

    return page;
  });
}

export function slugifyDocumentationTitle(title: string): string {
  const base = title
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `seite-${Date.now()}`;
}

export async function moveDocumentationPage(input: {
  actor: TenantDocumentationActorContext;
  pageId: string;
  newParentId: string | null;
  confirmAudienceBroaden?: boolean;
}) {
  const ctx = await loadPageAccessContext(
    input.pageId,
    input.actor.identity.tenantId,
  );
  if (!ctx) throw new Error("Page not found");
  const sourceAccess = await resolvePageEffectiveAccess(input.actor, input.pageId);
  if (!accessLevelPermits(sourceAccess, TenantDocumentationAccessLevel.EDIT)) {
    throw new Error("Forbidden");
  }

  if (input.newParentId) {
    const destAccess = await resolvePageEffectiveAccess(
      input.actor,
      input.newParentId,
    );
    if (!accessLevelPermits(destAccess, TenantDocumentationAccessLevel.EDIT)) {
      throw new Error("Forbidden destination");
    }
  }

  const broaden = await wouldMoveBroadenPublishAudience({
    pageId: input.pageId,
    tenantId: input.actor.identity.tenantId,
    newParentId: input.newParentId,
  });
  if (broaden.broadens && !input.confirmAudienceBroaden) {
    throw new Error("AUDIENCE_BROADEN_CONFIRM_REQUIRED");
  }

  return prisma.tenantDocumentationPage.update({
    where: { id: input.pageId },
    data: { parentId: input.newParentId },
  });
}

const DEFAULT_SPACE_SLUG = "vereinsleitung";

/** Read-only lookup for management lists that must not initialize a workspace. */
export function findExistingDefaultSpace(tenantId: string) {
  return prisma.tenantDocumentationSpace.findFirst({
    where: { tenantId, slug: DEFAULT_SPACE_SLUG },
    select: { id: true },
  });
}

export function canInitializeDocumentation(actor: TenantDocumentationActorContext) {
  return actor.permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_MANAGE)
    && actor.permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_EDIT)
    && actor.permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_VIEW);
}

/** No button for an empty existing space whose resource ACL denies the actor. */
export async function canInitializeExistingEmptySpace(actor: TenantDocumentationActorContext, spaceId: string) {
  if (!canInitializeDocumentation(actor)) return false;
  const tenantId = actor.identity.tenantId;
  const [space, count, grants] = await prisma.$transaction([
    prisma.tenantDocumentationSpace.findFirst({ where: { tenantId, id: spaceId, slug: DEFAULT_SPACE_SLUG }, select: { id: true } }),
    prisma.tenantDocumentationPage.count({ where: { tenantId, spaceId } }),
    prisma.tenantDocumentationAccessGrant.findMany({ where: { tenantId, spaceId, resourceType: TenantDocumentationResourceType.SPACE } }),
  ], { isolationLevel: "RepeatableRead" });
  if (!space || count !== 0) return false;
  return accessLevelPermits(resolveEffectivePageAccess(actor, {
    spaceGrants: grants, pageGrants: [], spaceHasExplicitGrants: grants.length > 0,
  }), TenantDocumentationAccessLevel.MANAGE);
}

/** Explicit first-page creation only. Never seed sample content, publish or create grants. */
export async function initializeDocumentation(actor: TenantDocumentationActorContext, rawTitle: string, templateId: DocumentationPageTemplateId = "blank") {
  if (!canInitializeDocumentation(actor)) throw new Error("Forbidden");
  const title = rawTitle.trim();
  if (!title || title.length > 120) throw new Error("Invalid title");
  const tenantId = actor.identity.tenantId;
  const actorUserId = actor.identity.userId;
  if (!tenantId || !actorUserId) throw new Error("Forbidden");

  return prisma.$transaction(async tx => {
    let space = await tx.tenantDocumentationSpace.findFirst({
      where: { tenantId, slug: DEFAULT_SPACE_SLUG },
    });
    if (space) {
      // Never reset an existing knowledge base, including archived or inaccessible contents.
      const count = await tx.tenantDocumentationPage.count({ where: { tenantId, spaceId: space.id } });
      if (count !== 0) throw new Error("Already initialized");
      const grants = await tx.tenantDocumentationAccessGrant.findMany({
        where: { tenantId, spaceId: space.id, resourceType: TenantDocumentationResourceType.SPACE },
      });
      const effective = resolveEffectivePageAccess(actor, {
        spaceGrants: grants, pageGrants: [], spaceHasExplicitGrants: grants.length > 0,
      });
      if (!accessLevelPermits(effective, TenantDocumentationAccessLevel.MANAGE)) throw new Error("Forbidden");
    } else {
      space = await tx.tenantDocumentationSpace.create({ data: {
        tenantId, slug: DEFAULT_SPACE_SLUG, title: "Vereinsleitung", ownerUserId: actorUserId,
      } });
    }
    const page = await tx.tenantDocumentationPage.create({ data: {
      tenantId, spaceId: space.id, title, slug: slugifyDocumentationTitle(title), sortOrder: 0,
    } });
    const initialState = yjsStateFromTemplateSections(documentationTemplateSections(templateId));
    await tx.tenantDocumentationPageDraft.create({ data: {
      pageId: page.id, tenantId, contentJson: yjsStateToRichTextSnapshot(initialState),
      yjsState: Buffer.from(initialState), revision: BigInt(0), saveStatus: TenantDocumentationDraftSaveStatus.SAVED,
      updatedByUserId: actorUserId,
    } });
    return page;
  }, { isolationLevel: "Serializable" });
}

