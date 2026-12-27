import { NextRequest, NextResponse } from "next/server";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiActiveTenantId } from "@/lib/tenants/active-tenant";
import { isLegacyMembershipClass, parseCategoryInput } from "@/lib/people/membership-category-policy";
import { listMembershipCategories, mutateMembershipCategory } from "@/lib/people/membership-category-service";

import { suggestMembershipCategory } from "@/lib/people/membership-category-suggestion";

const invalid = () => NextResponse.json({ error: "Eingaben prüfen." }, { status: 400 });
export async function GET(request: NextRequest) {
  const personId = request.nextUrl.searchParams.get("suggestFor");
  const access = personId === null
    ? await requireApiAnyPermission([PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.PEOPLE_MANAGE, PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE])
    : await requireApiPermission(PERMISSIONS.PEOPLE_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const tenant = await requireApiActiveTenantId();
  if (!tenant.ok || tenant.tenantId !== access.session.user.activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  if (personId === null) {
    return NextResponse.json({ categories: await listMembershipCategories(tenant.tenantId) });
  }
  if (!personId || personId.length > 128 || personId.trim() !== personId) return invalid();
  if (access.session.user.isImpersonating) {
    return NextResponse.json({ error: "Vorschläge erfordern eine eigene Sitzung." }, { status: 403 });
  }

  const [categories, preview] = await Promise.all([
    listMembershipCategories(tenant.tenantId),
    suggestMembershipCategory(tenant.tenantId, personId)
      .then(suggestion => ({ suggestion, suggestionUnavailable: false }))
      .catch(() => ({ suggestion: null, suggestionUnavailable: true })),
  ]);
  return NextResponse.json({ categories, ...preview }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const access = await requireApiPermission(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const tenant = await requireApiActiveTenantId();
  if (!tenant.ok || tenant.tenantId !== access.session.user.activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const values = parseCategoryInput(body);
  if (!values || !isLegacyMembershipClass(body.legacyType)) return invalid();
  const result = await mutateMembershipCategory(tenant.tenantId, access.session.user, { type: "create", values, legacyType: body.legacyType });
  return result.ok ? NextResponse.json({ category: result.category }, { status: 201 }) : NextResponse.json({ error: result.error }, { status: result.status });
}

export async function PATCH(request: NextRequest) {
  const access = await requireApiPermission(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const tenant = await requireApiActiveTenantId();
  if (!tenant.ok || tenant.tenantId !== access.session.user.activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      typeof body.id !== "string" || !body.id || body.id.length > 128 ||
      typeof body.version !== "string" || body.version.length > 40) return invalid();
  const common = { id: body.id, version: body.version };
  if (body.legacyType !== undefined) return invalid(); // compatibility class fixed at creation
  if (body.action === "edit") {
    const values = parseCategoryInput(body);
    if (!values) return invalid();
    const result = await mutateMembershipCategory(tenant.tenantId, access.session.user, { type: "edit", ...common, values });
    return result.ok ? NextResponse.json({ category: result.category }) : NextResponse.json({ error: result.error }, { status: result.status });
  }
  if (body.action !== "archive" && body.action !== "restore") return invalid();
  const result = await mutateMembershipCategory(tenant.tenantId, access.session.user, { type: body.action, ...common });
  return result.ok ? NextResponse.json({ category: result.category }) : NextResponse.json({ error: result.error }, { status: result.status });
}
