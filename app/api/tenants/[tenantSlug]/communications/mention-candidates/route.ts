/**
 * GET /api/tenants/[tenantSlug]/communications/mention-candidates?q=...
 *
 * COMM-01B: Tenant-scoped @mention candidate search.
 */

import { NextRequest, NextResponse } from "next/server";
import type { CommunicationTargetType } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { requireApiTenantContextForSlug } from "@/lib/tenants/active-tenant";
import { listMentionCandidatesForTenant } from "@/lib/communication/mention-candidates";
import { requireInternalCommentAccessForTarget } from "@/lib/communication/internal-comment-api-access";

type Context = { params: Promise<{ tenantSlug: string }> };

export async function GET(request: NextRequest, context: Context) {
  const { tenantSlug } = await context.params;

  const tenantResult = await requireApiTenantContextForSlug(tenantSlug);
  if (!tenantResult.ok) {
    return NextResponse.json({ error: tenantResult.error }, { status: tenantResult.status });
  }

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q") ?? "";
  const targetType = searchParams.get("targetType") as CommunicationTargetType | null;
  const targetId = searchParams.get("targetId");

  const access = targetType
    ? await requireInternalCommentAccessForTarget({
        tenantId: tenantResult.tenantId,
        tenantKey: tenantResult.tenant.key,
        targetType,
        targetId: targetId ?? undefined,
        mode: "view",
      })
    : await requireApiAnyPermission(
        [PERMISSIONS.REGISTRATIONS_VIEW, PERMISSIONS.REGISTRATIONS_EDIT],
        tenantResult.tenantId,
      ).then((result) =>
        result.ok
          ? ({ ok: true as const } as const)
          : { ok: false as const, status: result.status, error: result.error },
      );
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  try {
    const candidates = await listMentionCandidatesForTenant(tenantResult.tenant, query, {
      targetType: targetType ?? undefined,
      targetId: targetId ?? undefined,
    });
    return NextResponse.json({ candidates });
  } catch (error) {
    console.error("Mention candidate search failed:", error);
    return NextResponse.json(
      { error: "Erwähnungskandidaten konnten nicht geladen werden." },
      { status: 500 },
    );
  }
}
