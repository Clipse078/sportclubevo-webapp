/**
 * GET /api/publishing/overview
 *
 * Returns a unified publishing cockpit payload:
 *   - Status counts for news and pages (separately and combined)
 *   - Paginated, filterable list of publishable items (news + pages merged)
 *   - Workflow context (approvedDataOnly, permission flags)
 *
 * Query params:
 *   type   ALL | news | page        (default: ALL)
 *   status ALL | DRAFT | IN_REVIEW | SCHEDULED | PUBLISHED | ARCHIVED  (default: ALL)
 *   limit  1–200                    (default: 50)
 *   offset ≥0                       (default: 0)
 *
 * Live per-type read scope. View-only sources return published metadata only.
 * New clients use after for bounded traversal. Legacy offset remains supported.
 * Tenant isolation: tenantId from session — never from request params.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { publishingAccess } from "@/lib/publishing/overview-access";
import { getTenantContextFromSession } from "@/lib/tenants/context";
import { getPublishingOverview } from "@/lib/publishing/publishing-queries";
import type { FilterContentType, FilterStatus, PublishingOverviewResponse } from "@/lib/publishing/types";

function parseCursor(value: string) {
  if (value.length > 200) return null;
  const match = /^(\d{13})\.(news|page)\.([A-Za-z0-9_-]{1,128})$/.exec(value);
  if (!match) return null;
  return { updatedAt: new Date(Number(match[1])), type: match[2] as "news" | "page", id: match[3] };
}
const VALID_STATUSES: FilterStatus[] = [
  "ALL",
  "DRAFT",
  "IN_REVIEW",
  "SCHEDULED",
  "PUBLISHED",
  "ARCHIVED",
];

export async function GET(request: NextRequest) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.activeTenantId) return NextResponse.json({error:"Unauthorized"},{status:401});
  const access = await publishingAccess(session);
  if (!access) return NextResponse.json({error:"Forbidden"},{status:403});
  const { tenantId, canManageNews, canManagePages, readOnly } = access;
  const { searchParams } = new URL(request.url);
  const rawType = searchParams.get("type")?.toLowerCase();
  const typeFilter: FilterContentType = rawType === "news" || rawType === "page" ? rawType : "ALL";
  const rawStatus = (searchParams.get("status") ?? "ALL").toUpperCase() as FilterStatus;
  const statusFilter = readOnly ? "PUBLISHED" : VALID_STATUSES.includes(rawStatus) ? rawStatus : "ALL";
  const limit = Number(searchParams.get("limit") ?? "50");
  const offset = Number(searchParams.get("offset") ?? "0");
  const after = searchParams.get("after");
  const cursor = after === null ? undefined : parseCursor(after);
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) ||
      offset < 0 || offset > 2_147_483_000 || cursor === null || (cursor && offset)) {
    return NextResponse.json({ error: "Ungültige Seitenauswahl." }, { status: 400 });
  }
  const [tenantCtx, overview] = await Promise.all([
    readOnly ? null : getTenantContextFromSession(tenantId),
    getPublishingOverview({ ...access, typeFilter, statusFilter, limit: Math.min(limit, 200), offset, cursor }),
  ]);
  return NextResponse.json({
    ...overview,
    context: { approvedDataOnly: tenantCtx?.approvedDataOnly ?? true, canManageNews, canManagePages, readOnly },
  } satisfies PublishingOverviewResponse, { headers: { "Cache-Control": "private, no-store" } });
}
