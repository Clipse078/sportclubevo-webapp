import type { Session } from "next-auth";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import {
  resolveSponsorAudienceAuthorization,
  type SponsorAudienceAuthorization,
} from "@/lib/sponsoring/sponsor-authorization";

type SponsorApiSession = Session;

export type SponsorApiViewContext = {
  session: SponsorApiSession;
  tenantId: string;
  tenantKey: string;
  authorization: SponsorAudienceAuthorization;
};

export async function requireSponsorApiView():
  Promise<{ ok: true; ctx: SponsorApiViewContext } | { ok: false; response: NextResponse }> {
  const session = await auth();
  if (!session?.user?.id) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const tenant = await getActiveTenant();
  if (!tenant) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Tenant not found" }, { status: 404 }),
    };
  }

  const authorization = await resolveSponsorAudienceAuthorization({
    tenantId: tenant.id,
    tenantKey: tenant.key,
    userId: session.user.id,
  });

  if (!authorization.canViewSponsorData) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  return {
    ok: true,
    ctx: {
      session,
      tenantId: tenant.id,
      tenantKey: tenant.key,
      authorization,
    },
  };
}

export async function requireSponsorApiManage():
  Promise<{ ok: true; ctx: SponsorApiViewContext } | { ok: false; response: NextResponse }> {
  const view = await requireSponsorApiView();
  if (!view.ok) {
    return view;
  }
  if (!view.ctx.authorization.canManageSponsorData) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }
  return view;
}