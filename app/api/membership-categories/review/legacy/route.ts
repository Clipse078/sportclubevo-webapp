import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiActiveTenantId } from "@/lib/tenants/active-tenant";
import { readMembershipLegacyRecords, type MembershipLegacyReviewFilter } from "@/lib/people/membership-category-review";
import { MembershipCategoryAssignmentError, updateCategorizedMembership } from "@/lib/people/membership-service";
import { isMembershipAdapterWriteConflict } from "@/lib/people/membership-category-write-conflict";

const invalid = () => privateInboxJson({ error: "Eingaben prüfen." }, 400);
function identifier(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);
}
function validVersion(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
async function ownMembershipReviewAccess() {
  const access = await requireApiPermission(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS);
  if (!access.ok) return { ok: false as const, response: privateInboxJson({ error: access.error }, access.status) };
  const user = access.session.user;
  if (!user.id || user.isImpersonating || (user.effectiveUserId && user.effectiveUserId !== user.id) ||
      (user.actorUserId && user.actorUserId !== user.id)) {
    return { ok: false as const, response: privateInboxJson({ error: "Die Prüfung erfordert eine eigene Vereinssitzung." }, 403) };
  }
  const tenant = await requireApiActiveTenantId();
  if (!tenant.ok || tenant.tenantId !== user.activeTenantId) {
    return { ok: false as const, response: privateInboxJson({ error: "Kein Mandanten-Kontext." }, 403) };
  }
  return { ok: true as const, user, userId: user.id, tenantId: tenant.tenantId };
}
export async function GET(request: NextRequest) {
  const access = await ownMembershipReviewAccess();
  if (!access.ok) return access.response;
  const params = request.nextUrl.searchParams;
  const filter = params.get("filter") ?? "all";
  const after = params.get("after");
  if (!["all", "unclassified", "archived"].includes(filter) ||
      (after !== null && !identifier(after)) ||
      params.size !== Number(params.has("filter")) + Number(params.has("after"))) return invalid();
  try {
    const page = await readMembershipLegacyRecords(access.tenantId, access.userId, filter as MembershipLegacyReviewFilter, after);
    return page ? privateInboxJson({ page }) : privateInboxJson({ error: "Keine Berechtigung für die Bestandsprüfung." }, 403);
  } catch {
    return privateInboxJson({ error: "Der Bestand konnte nicht geladen werden." }, 503);
  }
}
export async function PATCH(request: NextRequest) {
  const access = await ownMembershipReviewAccess();
  if (!access.ok) return access.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 4 ||
      !identifier(body.personId) || !identifier(body.membershipId) || !identifier(body.categoryId) ||
      !validVersion(body.expectedUpdatedAt)) return invalid();
  try {
    const result = await updateCategorizedMembership(access.tenantId, body.personId, body.membershipId,
      body.categoryId, {}, access.user, { expectedUpdatedAt: body.expectedUpdatedAt });
    return privateInboxJson({ id: result.id });
  } catch (error) {
    if (error instanceof MembershipCategoryAssignmentError) return privateInboxJson({ error: error.message }, error.status);
    if (isMembershipAdapterWriteConflict(error) ||
        (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2025"].includes(error.code))) {
      return privateInboxJson({ error: "Die Zuordnung hat sich geändert. Bitte erneut prüfen." }, 409);
    }
    return privateInboxJson({ error: "Die Zuordnung konnte nicht gespeichert werden." }, 503);
  }
}
