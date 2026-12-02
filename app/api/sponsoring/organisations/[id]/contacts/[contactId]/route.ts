import { NextRequest, NextResponse } from "next/server";
import {
  resolveTenantSponsorContact,
  SponsorOrganisationValidationError,
  updateSponsorContact,
} from "@/lib/sponsoring/sponsor-organisation-service";
import {
  requireSponsorApiManage,
  requireSponsorApiView,
} from "@/lib/sponsoring/sponsor-api-access";

type RouteContext = { params: Promise<{ id: string; contactId: string }> };

export async function GET(_req: NextRequest, { params }: RouteContext) {
  const access = await requireSponsorApiView();
  if (!access.ok) {
    return access.response;
  }

  const { id: organisationId, contactId } = await params;
  const contact = await resolveTenantSponsorContact(
    access.ctx.tenantId,
    contactId,
    organisationId,
  );

  if (!contact) {
    return NextResponse.json({ error: "Kontakt nicht gefunden." }, { status: 404 });
  }

  return NextResponse.json({ contact });
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const access = await requireSponsorApiManage();
  if (!access.ok) {
    return access.response;
  }

  const { id: organisationId, contactId } = await params;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (
    body.sponsorOrganisationId !== undefined &&
    String(body.sponsorOrganisationId) !== organisationId
  ) {
    return NextResponse.json(
      { error: "Kontakt gehört nicht zu dieser Sponsor-Organisation." },
      { status: 400 },
    );
  }

  try {
    const updated = await updateSponsorContact({
      tenantId: access.ctx.tenantId,
      sponsorOrganisationId: organisationId,
      contactId,
      ...(body.firstName !== undefined ? { firstName: String(body.firstName) } : {}),
      ...(body.lastName !== undefined ? { lastName: String(body.lastName) } : {}),
      ...("email" in body
        ? {
            email:
              body.email === null || body.email === undefined ? null : String(body.email),
          }
        : {}),
      ...("phone" in body
        ? {
            phone:
              body.phone === null || body.phone === undefined ? null : String(body.phone),
          }
        : {}),
      ...(body.isPrimary !== undefined ? { isPrimary: body.isPrimary === true } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive !== false } : {}),
    });

    if (!updated) {
      return NextResponse.json({ error: "Kontakt nicht gefunden." }, { status: 404 });
    }

    return NextResponse.json({ id: updated.id });
  } catch (error) {
    if (error instanceof SponsorOrganisationValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}