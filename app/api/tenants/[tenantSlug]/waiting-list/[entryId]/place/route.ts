import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { requireApiTenantContextForSlug } from "@/lib/tenants/active-tenant";
import { AdmissionError, reviewWaitingListAdmission } from "@/lib/registrations/waiting-list-placement";

type Context = { params: Promise<{ tenantSlug: string; entryId: string }> };
const target = z.string().trim().min(1).max(128).nullable();
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), teamSeasonId: target }).strict(),
  z.object({ action: z.literal("place"), teamSeasonId: target, revision: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
]);

export async function POST(request: NextRequest, context: Context) {
  const { tenantSlug, entryId } = await context.params;
  const tenantResult = await requireApiTenantContextForSlug(tenantSlug);
  if (!tenantResult.ok) return NextResponse.json({ error: tenantResult.error }, { status: tenantResult.status });
  const access = await requireApiAnyPermission([PERMISSIONS.REGISTRATIONS_EDIT], tenantResult.tenantId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const scope = ownAccountMembershipScope(access.session.user);
  if (!scope || scope.tenantId !== tenantResult.tenantId) return NextResponse.json({ error: "Kein Zugriff." }, { status: 403 });
  const parsed = command.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bitte die Aufnahme zuerst prüfen." }, { status: 400 });
  try {
    return NextResponse.json(await reviewWaitingListAdmission(tenantSlug, entryId, scope, parsed.data));
  } catch (error) {
    if (error instanceof AdmissionError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Aufnahme konnte nicht durchgeführt werden." }, { status: 500 });
  }
}
