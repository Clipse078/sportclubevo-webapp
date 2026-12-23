import { prisma } from "@/lib/db/prisma";
import { assertTenantId, CommunicationServiceError } from "@/lib/communication/errors";
import { requireSponsorAudienceSelect } from "@/lib/sponsoring/sponsor-authorization";
import { INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { listAuthorizedContextEmailHistory } from "@/lib/communication/inbox/context-email-history";

/**
 * Context-specific access adapter: no new role or access implied by a sponsor
 * permission, and inbox permission alone never grants sponsor profile access.
 * Inactive sponsor records retain historical read access; this never permits send.
 */
export async function listSponsorContextEmailHistory(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
  sponsorOrganisationId: string;
  cursor?: string;
}) {
  const tenantId = assertTenantId(input.tenantId);
  await requireSponsorAudienceSelect({ tenantId, tenantKey: input.tenantKey, userId: input.userId });
  const effective = await getRequestEffectivePermissions(input.userId, tenantId);
  if (!INBOX_VIEW_PERMISSIONS.some((permission) =>
    effective.tenant.includes(permission) || effective.platform.includes(permission))) {
    throw new CommunicationServiceError("TENANT_FORBIDDEN", "Kein Zugriff auf das Kommunikationscenter.");
  }
  const sponsor = await prisma.sponsorOrganisation.findFirst({
    where: { tenantId, id: input.sponsorOrganisationId },
    select: { id: true },
  });
  if (!sponsor) throw new CommunicationServiceError("TARGET_NOT_FOUND", "Sponsor nicht gefunden.");
  return listAuthorizedContextEmailHistory({
    tenantId, contextKind: "SPONSOR_ORGANISATION", contextId: sponsor.id,
  }, input.cursor);
}
