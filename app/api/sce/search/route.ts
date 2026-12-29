import { NextResponse } from "next/server";
import { requireApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { SEARCH_PERMISSIONS, searchRecords } from "@/lib/sce/global-search/server";

export const dynamic = "force-dynamic";

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

// Read-only POST: sensitive search terms are not put in URLs, access logs or history.
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return reply({ error: "Invalid request" }, 415);
  const body = await request.json().catch(() => null);
  if (typeof body?.query !== "string" || body.query.length > 180) return reply({ error: "Invalid query" }, 400);
  try {
    const access = await requireApiTenantPermissionContext(SEARCH_PERMISSIONS);
    if (!access.ok) return access.status === 401 ? reply({ error: "Unauthorized" }, 401) : reply({ results: [] });
    return reply({ results: await searchRecords(access.context, body.query) });
  } catch {
    // No raw query, title or account identifiers in search logs or error responses.
    return reply({ error: "Search unavailable" }, 503);
  }
}
