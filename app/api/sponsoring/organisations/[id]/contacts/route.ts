import { NextRequest, NextResponse } from "next/server";
import {
  createSponsorContact,
  getSponsorOrganisationDetail,
  SponsorOrganisationValidationError,
} from "@/lib/sponsoring/sponsor-organisation-service";
import {
  requireSponsorApiManage,
  requireSponsorApiView,
} from "@/lib/sponsoring/sponsor-api-access";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: RouteContext) {
  const access = await requireSponsorApiView();
  if (!access.ok) {
    return access.response;
  }

  const { id } = await params;
  const organisation = await getSponsorOrganisationDetail(access.ctx.tenantId, id);
  if (!organisation) {
    return NextResponse.json({ error: "Sponsor nicht gefunden." }, { status: 404 });
  }

  return NextResponse.json({ contacts: organisation.contacts });
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const access = await requireSponsorApiManage();
  if (!access.ok) {
    return access.response;
  }

  const { id: sponsorOrganisationId } = await params;

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    if (
      body.sponsorOrganisationId !== undefined &&
      String(body.sponsorOrganisationId) !== sponsorOrganisationId
    ) {
      return NextResponse.json(
        { error: "Kontakt gehört nicht zu dieser Sponsor-Organisation." },
        { status: 400 },
      );
    }

    const created = await createSponsorContact({
      tenantId: access.ctx.tenantId,
      sponsorOrganisationId,
      firstName: String(body.firstName ?? ""),
      lastName: String(body.lastName ?? ""),
      email:
        body.email === null || body.email === undefined ? null : String(body.email),
      phone:
        body.phone === null || body.phone === undefined ? null : String(body.phone),
      isPrimary: body.isPrimary === true,
      isActive: body.isActive !== false,
    });

    if (!created) {
      return NextResponse.json({ error: "Sponsor nicht gefunden." }, { status: 404 });
    }

    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (error) {
    if (error instanceof SponsorOrganisationValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}