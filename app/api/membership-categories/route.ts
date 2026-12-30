import { NextRequest, NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiActiveTenantId } from "@/lib/tenants/active-tenant";
import { parseMembershipDay } from "@/lib/people/membership-validation";
import { isLegacyMembershipClass, parseCategoryInput } from "@/lib/people/membership-category-policy";
import { initializeMembershipCategories, listMembershipCategories, mutateMembershipCategory } from "@/lib/people/membership-category-service";

import { suggestMembershipCategory } from "@/lib/people/membership-category-suggestion";
import { readMembershipCategoryReview } from "@/lib/people/membership-category-review";

const invalid = () => NextResponse.json({ error: "Eingaben prüfen." }, { status: 400 });
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.has("review")) {
    if (params.size !== 1 || params.get("review") !== "legacy") {
      return privateInboxJson({ error: "Eingaben prüfen." }, 400);
    }
    const access = await requireApiPermission(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS);
    if (!access.ok) return privateInboxJson({ error: access.error }, access.status);
    const user = access.session.user;
    if (!user.id || user.isImpersonating || (user.effectiveUserId && user.effectiveUserId !== user.id) ||
        (user.actorUserId && user.actorUserId !== user.id)) {
      return privateInboxJson({ error: "Die Prüfung erfordert eine eigene Vereinssitzung." }, 403);
    }
    const tenant = await requireApiActiveTenantId();
    if (!tenant.ok || tenant.tenantId !== user.activeTenantId) {
      return privateInboxJson({ error: "Kein Mandanten-Kontext." }, 403);
    }
    try {
      const review = await readMembershipCategoryReview(tenant.tenantId, user.id);
      return review
        ? privateInboxJson({ review })
        : privateInboxJson({ error: "Keine Berechtigung für die Bestandsprüfung." }, 403);
    } catch {
      return privateInboxJson({ error: "Der Bestand konnte nicht geprüft werden." }, 503);
    }
  }
  const personId = params.get("suggestFor");
  const access = personId === null
    ? await requireApiAnyPermission([PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.PEOPLE_MANAGE, PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE])
    : await requireApiPermission(PERMISSIONS.PEOPLE_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const tenant = await requireApiActiveTenantId();
  if (!tenant.ok || tenant.tenantId !== access.session.user.activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  if (personId === null) {
    return NextResponse.json({ categories: await listMembershipCategories(tenant.tenantId) });
  }
  const effectiveDay = params.get("onDate");
  if (!personId || personId.length > 128 || personId.trim() !== personId ||
      params.size !== (effectiveDay === null ? 1 : 2) ||
      (effectiveDay !== null && !parseMembershipDay(effectiveDay))) return invalid();
  const user = access.session.user;
  if (!user.id || user.isImpersonating || (user.effectiveUserId && user.effectiveUserId !== user.id) || (user.actorUserId && user.actorUserId !== user.id)) {
    return NextResponse.json({ error: "Vorschläge erfordern eine eigene Sitzung." }, { status: 403 });
  }

  const [categories, preview] = await Promise.all([
    listMembershipCategories(tenant.tenantId),
    (effectiveDay === null ? suggestMembershipCategory(tenant.tenantId, personId) : suggestMembershipCategory(tenant.tenantId, personId, effectiveDay))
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
  if (body?.action === "initialize") {
    if (Object.keys(body).length !== 2 || !Object.hasOwn(body, "categories")) return privateInboxJson({ error: "Eingaben prüfen." }, 400);
    try {
      const result = await initializeMembershipCategories(tenant.tenantId, access.session.user, body.categories);
      return result.ok ? privateInboxJson({ categories: result.categories }, 201) : privateInboxJson({ error: result.error }, result.status);
    } catch {
      return privateInboxJson({ error: "Die Einrichtung konnte nicht gespeichert werden." }, 503);
    }
  }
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
