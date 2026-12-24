import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import {
  resolveSponsorAudienceAuthorization,
  type SponsorAudienceAuthorization,
} from "@/lib/sponsoring/sponsor-authorization";
export type SponsorRouteAccess = {
  userId: string;
  tenant: NonNullable<Awaited<ReturnType<typeof getActiveTenant>>>;
  authorization: SponsorAudienceAuthorization;
  canDeleteSponsorData: boolean;
  canChangeSponsorStatus: boolean;
};

export async function requireSponsorRouteAccess(): Promise<SponsorRouteAccess> {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const tenant = await getActiveTenant();
  if (!tenant) {
    redirect("/dashboard");
  }

  const authorization = await resolveSponsorAudienceAuthorization({
    tenantId: tenant.id,
    tenantKey: tenant.key,
    userId: session.user.id,
  });

  if (!authorization.canViewSponsorData) {
    redirect("/dashboard");
  }

  return {
    userId: session.user.id,
    tenant,
    authorization,
    canDeleteSponsorData: authorization.canDeleteSponsorData === true && !session.user.isImpersonating,
    canChangeSponsorStatus: authorization.canManageSponsorData && !session.user.isImpersonating,
  };
}