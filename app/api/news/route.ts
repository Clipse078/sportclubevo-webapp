/**
 * GET  /api/news  — list news articles (admin, all statuses).
 * POST /api/news  — create a new draft article.
 *
 * Readers get published summaries only. Editor and publishing gates are distinct.
 * Isolation:  tenantId from session — never from request body.
 */

import { NextRequest, NextResponse } from "next/server";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { NEWS_READ_PERMISSIONS, NEWS_WRITE_PERMISSIONS } from "@/lib/permissions/content-view-permissions";
import {
  listNewsArticlesAdmin,
  listNewsDirectory,
  countNewsArticlesAdmin,
  createNewsArticle,
  isSlugAvailable,
  slugify,
  type ArticleStatus,
} from "@/lib/news/admin-queries";

const VALID_STATUSES: ArticleStatus[] = [
  "DRAFT",
  "IN_REVIEW",
  "SCHEDULED",
  "PUBLISHED",
  "ARCHIVED",
];

// ── GET /api/news ─────────────────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const directory = searchParams.get("directory");
  if (directory!==null && !["read","edit","publish"].includes(directory)) {
    return NextResponse.json({error:"Ungültige Ansicht."},{status:400});
  }
  // A requested directory mode can only increase the required permission.
  const access = await requireApiAnyPermission(directory==="publish" ? [PERMISSIONS.NEWS_MANAGE]
    : directory==="edit" ? [...NEWS_WRITE_PERMISSIONS] : [...NEWS_READ_PERMISSIONS]);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantId = access.session.user?.activeTenantId;
  if (!tenantId) {
    return NextResponse.json({ error: "Kein Mandant in der Sitzung." }, { status: 401 });
  }

  let canWrite = directory==="edit" || directory==="publish";
  if (directory===null) {
    // Preserve legacy editor payloads without relying on stale login grants.
    const actor = access.session.user.effectiveUserId ?? access.session.user.id;
    const live = await getRequestEffectivePermissions(actor,tenantId);
    canWrite = NEWS_WRITE_PERMISSIONS.some(key=>live.tenant.includes(key)||live.platform.includes(key));
  }
  const rawStatus = searchParams.get("status")?.toUpperCase();
  let status = VALID_STATUSES.includes(rawStatus as ArticleStatus)
    ? (rawStatus as ArticleStatus)
    : undefined;
  if (!canWrite) {
    status = "PUBLISHED";
  }
  const requestedLimit = Number(searchParams.get("limit"));
  const requestedOffset = Number(searchParams.get("offset"));
  const limit = Number.isSafeInteger(requestedLimit) && requestedLimit>0
    ? Math.min(requestedLimit,200) : directory===null ? 50 : 25;
  const offset = Number.isSafeInteger(requestedOffset) && requestedOffset>=0 && requestedOffset<=2_147_483_647
    ? requestedOffset : 0;
  const list = directory===null && canWrite ? listNewsArticlesAdmin : listNewsDirectory;

  const [articles, total] = await Promise.all([
    list({ tenantId, status, limit, offset }),
    countNewsArticlesAdmin(tenantId, status),
  ]);

  return NextResponse.json({ articles, meta: { total, limit, offset } }, {headers:{"Cache-Control":"private, no-store"}});
}

// ── POST /api/news ────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  const access = await requireApiAnyPermission([...NEWS_WRITE_PERMISSIONS]);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantId = access.session.user?.activeTenantId;
  if (!tenantId) {
    return NextResponse.json({ error: "Kein Mandant in der Sitzung." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger JSON-Body." }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "Titel ist erforderlich." }, { status: 400 });
  }

  const content = typeof body.content === "string" ? body.content : "";
  const contentJson =
    body.contentJson !== null &&
    typeof body.contentJson === "object" &&
    (body.contentJson as Record<string, unknown>).type === "doc"
      ? body.contentJson
      : undefined;

  let slug = typeof body.slug === "string" ? body.slug.trim() : "";
  if (!slug) slug = slugify(title);

  let finalSlug = slug;
  let counter = 1;
  while (!(await isSlugAvailable(tenantId, finalSlug))) {
    finalSlug = `${slug}-${counter++}`;
  }

  const article = await createNewsArticle({
    tenantId,
    slug: finalSlug,
    title,
    content,
    contentJson,
    excerpt: typeof body.excerpt === "string" ? body.excerpt.trim() || null : null,
    imageUrl: typeof body.imageUrl === "string" ? body.imageUrl.trim() || null : null,
    heroMediaId: typeof body.heroMediaId === "string" ? body.heroMediaId : null,
    channels: Array.isArray(body.channels) ? (body.channels as string[]) : null,
    scheduledAt: typeof body.scheduledAt === "string" ? new Date(body.scheduledAt) : null,
    authorName: typeof body.authorName === "string" ? body.authorName.trim() || null : null,
    authorPersonId: typeof body.authorPersonId === "string" ? body.authorPersonId : null,
    tags: Array.isArray(body.tags) ? (body.tags as string[]) : null,
  });

  return NextResponse.json({ article }, { status: 201 });
}
