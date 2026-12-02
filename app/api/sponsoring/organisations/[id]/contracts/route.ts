import { NextRequest, NextResponse } from "next/server";
import {
  createSponsorContract,
  listSponsorContractsForOrganisation,
  SponsorContractValidationError,
} from "@/lib/sponsoring/sponsor-contract-service";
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

  const { id: sponsorOrganisationId } = await params;
  const contracts = await listSponsorContractsForOrganisation(
    access.ctx.tenantId,
    sponsorOrganisationId,
  );

  if (contracts === null) {
    return NextResponse.json({ error: "Sponsor nicht gefunden." }, { status: 404 });
  }

  return NextResponse.json({ contracts });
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
        { error: "Vertrag gehört nicht zu dieser Sponsor-Organisation." },
        { status: 400 },
      );
    }

    const created = await createSponsorContract({
      tenantId: access.ctx.tenantId,
      sponsorOrganisationId,
      status: body.status !== undefined ? String(body.status) : undefined,
      startDate: String(body.startDate ?? ""),
      endDate:
        body.endDate === null || body.endDate === undefined
          ? null
          : String(body.endDate),
      cancellationNoticeDays: body.cancellationNoticeDays,
      internalNotes:
        body.internalNotes === null || body.internalNotes === undefined
          ? null
          : String(body.internalNotes),
    });

    if (!created) {
      return NextResponse.json({ error: "Sponsor nicht gefunden." }, { status: 404 });
    }

    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (error) {
    if (error instanceof SponsorContractValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}