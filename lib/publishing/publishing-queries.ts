/**
 * Publishing Center — unified query layer.
 *
 * Aggregates NewsArticle and WebsitePage into one list with shared
 * PublishableItem shape. All queries are tenant-scoped.
 */

import { prisma } from "@/lib/db/prisma";
import type {
  FilterContentType,
  FilterStatus,
  PublishableItem,
  PublishingStatus,
  PublishingStatusCounts,
} from "./types";

// ── Helpers ────────────────────────────────────────────────────────────────────

function emptyStatusCounts(): PublishingStatusCounts {
  return { DRAFT: 0, IN_REVIEW: 0, SCHEDULED: 0, PUBLISHED: 0, ARCHIVED: 0, total: 0 };
}

function resolveNewsAuthor(
  authorName: string | null,
  authorPerson: { firstName: string; lastName: string; displayName: string | null } | null,
): string | null {
  if (authorPerson) {
    return authorPerson.displayName ?? `${authorPerson.firstName} ${authorPerson.lastName}`.trim();
  }
  return authorName ?? null;
}

function resolvePageAuthor(
  authorPerson: { firstName: string; lastName: string; displayName: string | null } | null,
): string | null {
  if (!authorPerson) return null;
  return authorPerson.displayName ?? `${authorPerson.firstName} ${authorPerson.lastName}`.trim();
}

// ── Status counts ─────────────────────────────────────────────────────────────

export async function getNewsStatusCounts(tenantId: string, publishedOnly = false): Promise<PublishingStatusCounts> {
  const groups = await prisma.newsArticle.groupBy({
    by: ["status"],
    where: { tenantId, ...(publishedOnly ? { status: "PUBLISHED" as const } : {}) },
    _count: { _all: true },
  });
  const counts = emptyStatusCounts();
  for (const g of groups) {
    const s = g.status as PublishingStatus;
    counts[s] = g._count._all;
    counts.total += g._count._all;
  }
  return counts;
}

export async function getPageStatusCounts(tenantId: string, publishedOnly = false): Promise<PublishingStatusCounts> {
  const groups = await prisma.websitePage.groupBy({
    by: ["status"],
    where: { tenantId, ...(publishedOnly ? { status: "PUBLISHED" as const } : {}) },
    _count: { _all: true },
  });
  const counts = emptyStatusCounts();
  for (const g of groups) {
    const s = g.status as PublishingStatus;
    counts[s] = g._count._all;
    counts.total += g._count._all;
  }
  return counts;
}

function mergeCounts(
  a: PublishingStatusCounts,
  b: PublishingStatusCounts,
): PublishingStatusCounts {
  return {
    DRAFT: a.DRAFT + b.DRAFT,
    IN_REVIEW: a.IN_REVIEW + b.IN_REVIEW,
    SCHEDULED: a.SCHEDULED + b.SCHEDULED,
    PUBLISHED: a.PUBLISHED + b.PUBLISHED,
    ARCHIVED: a.ARCHIVED + b.ARCHIVED,
    total: a.total + b.total,
  };
}

// ── Item list ─────────────────────────────────────────────────────────────────

export type ListPublishableItemsInput = {
  tenantId: string;
  typeFilter: FilterContentType;
  statusFilter: FilterStatus;
  /** Whether the caller can see/manage news. */
  canManageNews: boolean;
  /** Whether the caller can see/manage pages. */
  canManagePages: boolean;
  limit: number;
  offset: number;
  canReadNews?: boolean;
  canReadPages?: boolean;
  cursor?: { updatedAt: Date; type: "news" | "page"; id: string };
};

const newsAuthorPersonSelect = {
  id: true,
  firstName: true,
  lastName: true,
  displayName: true,
} as const;

const newsListSelect = {
  id: true,
  slug: true,
  title: true,
  status: true,
  authorName: true,
  authorPerson: { select: newsAuthorPersonSelect },
  updatedAt: true,
  publishedAt: true,
  scheduledAt: true,
} as const;

const pageListSelect = {
  id: true,
  slug: true,
  title: true,
  status: true,
  authorPerson: { select: newsAuthorPersonSelect },
  updatedAt: true,
  publishedAt: true,
  scheduledAt: true,
} as const;

type AuthorPersonSnippet = {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
} | null;

type NewsRow = {
  id: string;
  slug: string;
  title: string;
  status: string;
  authorName: string | null;
  authorPerson: AuthorPersonSnippet;
  updatedAt: Date;
  publishedAt: Date | null;
  scheduledAt: Date | null;
};

type PageRow = {
  id: string;
  slug: string;
  title: string;
  status: string;
  authorPerson: AuthorPersonSnippet;
  updatedAt: Date;
  publishedAt: Date | null;
  scheduledAt: Date | null;
};

// Same order in both queries and the stable merge. At equal timestamps all
// news precedes pages. Compare IDs only within a source using DB collation.
function afterBoundary(type: "news" | "page", cursor: ListPublishableItemsInput["cursor"]) {
  if (!cursor) return {};
  const older = { updatedAt: { lt: cursor.updatedAt } };
  if (type === cursor.type) return { OR: [older, { updatedAt: cursor.updatedAt, id: { lt: cursor.id } }] };
  return { OR: type === "page" ? [older, { updatedAt: cursor.updatedAt }] : [older] };
}

async function readWindow(input: ListPublishableItemsInput) {
  const { tenantId, typeFilter, statusFilter, canManageNews, canManagePages, limit, offset, cursor } = input;
  const includePublished = statusFilter === "ALL" || statusFilter === "PUBLISHED";
  const fetchNews = typeFilter !== "page" && (canManageNews || (input.canReadNews && includePublished));
  const fetchPages = typeFilter !== "news" && (canManagePages || (input.canReadPages && includePublished));
  const statusWhere = (manage: boolean) => !manage ? { status: "PUBLISHED" as const }
    : statusFilter === "ALL" ? {} : { status: statusFilter };
  const orderBy = [{ updatedAt: "desc" as const }, { id: "desc" as const }];
  const readSelect = { id:true, slug:true, title:true, status:true, updatedAt:true, publishedAt:true } as const;
  const mergedOffset = fetchNews && fetchPages ? offset : 0;
  const window = { orderBy, take: limit + mergedOffset + 1, skip: offset - mergedOffset };
  const [newsRowsRaw, pageRowsRaw] = await Promise.all([
    fetchNews ? prisma.newsArticle.findMany({
      where: { tenantId, ...statusWhere(canManageNews), ...afterBoundary("news",cursor) },
      ...window, select: canManageNews ? newsListSelect : readSelect,
    }) : [],
    fetchPages ? prisma.websitePage.findMany({
      where: { tenantId, ...statusWhere(canManagePages), ...afterBoundary("page",cursor) },
      ...window, select: canManagePages ? pageListSelect : readSelect,
    }) : [],
  ]);

  const newsRows = newsRowsRaw as unknown as NewsRow[];
  const pageRows = pageRowsRaw as unknown as PageRow[];

  // Map to unified shape
  const newsItems: PublishableItem[] = newsRows.map((a) => ({
    id: a.id,
    type: "news" as const,
    title: a.title,
    slug: a.slug,
    status: a.status as PublishingStatus,
    authorDisplay: canManageNews ? resolveNewsAuthor(a.authorName, a.authorPerson) : null,
    updatedAt: a.updatedAt.toISOString(),
    publishedAt: a.publishedAt ? a.publishedAt.toISOString() : null,
    scheduledAt: canManageNews && a.scheduledAt ? a.scheduledAt.toISOString() : null,
    editHref: canManageNews ? `/dashboard/website/news/${a.id}/edit` : "",
  }));

  const pageItems: PublishableItem[] = pageRows.map((p) => ({
    id: p.id,
    type: "page" as const,
    title: p.title,
    slug: p.slug,
    status: p.status as PublishingStatus,
    authorDisplay: canManagePages ? resolvePageAuthor(p.authorPerson) : null,
    updatedAt: p.updatedAt.toISOString(),
    publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
    scheduledAt: canManagePages && p.scheduledAt ? p.scheduledAt.toISOString() : null,
    editHref: canManagePages ? `/dashboard/website/pages/${p.id}/edit` : "",
  }));

  // Merge and sort by updatedAt descending
  const merged = [...newsItems, ...pageItems].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  const items = merged.slice(mergedOffset, mergedOffset + limit);
  const last = items.at(-1);
  const nextCursor = last && merged.length > mergedOffset + limit
    ? [Date.parse(last.updatedAt), last.type, last.id].join(".") : null;
  return { items, nextCursor };
}

export type GetPublishingOverviewInput = ListPublishableItemsInput;

export async function getPublishingOverview(input: GetPublishingOverviewInput) {
  const [news, pages, window] = await Promise.all([
    input.canManageNews || input.canReadNews
      ? getNewsStatusCounts(input.tenantId, !input.canManageNews) : emptyStatusCounts(),
    input.canManagePages || input.canReadPages
      ? getPageStatusCounts(input.tenantId, !input.canManagePages) : emptyStatusCounts(),
    readWindow(input),
  ]);
  const all = mergeCounts(news, pages);
  const source = input.typeFilter === "news" ? news : input.typeFilter === "page" ? pages : all;
  const total = input.statusFilter === "ALL" ? source.total : source[input.statusFilter];
  return {
    items: window.items,
    counts: { all, news, pages },
    meta: { total, limit: input.limit, offset: input.offset, nextCursor: window.nextCursor },
  };
}

export async function listPublishableItems(input: ListPublishableItemsInput) {
  const result = await getPublishingOverview(input);
  return { items: result.items, total: result.meta.total };
}
