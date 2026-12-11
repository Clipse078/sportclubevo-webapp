import { NextRequest, NextResponse } from "next/server";
import {
  resolveTenantSponsorContract,
  SponsorContractValidationError,
  updateSponsorContract,
} from "@/lib/sponsoring/sponsor-contract-service";
import {
  requireSponsorApiManage,
  requireSponsorApiView,
} from "@/lib/sponsoring/sponsor-api-access";

type RouteContext = { params: Promise<{ id: string; contractId: string }> };

export async function GET(_req: NextRequest, { params }: RouteContext) {
  const access = await requireSponsorApiView();
  if (!access.ok) {
    return access.response;
  }

  const { id: organisationId, contractId } = await params;
  const contract = await resolveTenantSponsorContract(
    access.ctx.tenantId,
    contractId,
    organisationId,
  );

  if (!contract) {
    return NextResponse.json({ error: "Vertrag nicht gefunden." }, { status: 404 });
  }

  return NextResponse.json({
    contract: {
      ...contract,
      startDate: contract.startDate.toISOString().slice(0, 10),
      endDate: contract.endDate ? contract.endDate.toISOString().slice(0, 10) : null,
    },
  });
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const access = await requireSponsorApiManage();
  if (!access.ok) {
    return access.response;
  }

  const { id: organisationId, contractId } = await params;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (
    body.sponsorOrganisationId !== undefined &&
    String(body.sponsorOrganisationId) !== organisationId
  ) {
    return NextResponse.json(
      { error: "Vertrag gehört nicht zu dieser Sponsor-Organisation." },
      { status: 400 },
    );
  }

  try {
    const updated = await updateSponsorContract({
      tenantId: access.ctx.tenantId,
      sponsorOrganisationId: organisationId,
      contractId,
      ...(body.status !== undefined ? { status: String(body.status) } : {}),
      ...(body.startDate !== undefined ? { startDate: String(body.startDate) } : {}),
      ...("endDate" in body
        ? {
            endDate:
              body.endDate === null || body.endDate === undefined
                ? null
                : String(body.endDate),
          }
        : {}),
      ...("cancellationNoticeDays" in body
        ? { cancellationNoticeDays: body.cancellationNoticeDays }
        : {}),
      ...("internalNotes" in body
        ? {
            internalNotes:
              body.internalNotes === null || body.internalNotes === undefined
                ? null
                : String(body.internalNotes),
          }
        : {}),
    });

    if (!updated) {
      return NextResponse.json({ error: "Vertrag nicht gefunden." }, { status: 404 });
    }

    return NextResponse.json({ id: updated.id });
  } catch (error) {
    if (error instanceof SponsorContractValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}