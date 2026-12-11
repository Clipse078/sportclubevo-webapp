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

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Ungültige Vertragsdaten." }, { status: 400 });
  }
  const payload = body as Record<string, unknown>;
  if (
    payload.sponsorOrganisationId !== undefined &&
    String(payload.sponsorOrganisationId) !== organisationId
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
      tenantKey: access.ctx.tenantKey,
      reminders: payload.reminders,
      ...(payload.status !== undefined ? { status: String(payload.status) } : {}),
      ...(payload.startDate !== undefined ? { startDate: String(payload.startDate) } : {}),
      ...("endDate" in payload
        ? {
            endDate:
              payload.endDate === null || payload.endDate === undefined
                ? null
                : String(payload.endDate),
          }
        : {}),
      ...("cancellationNoticeDays" in payload
        ? { cancellationNoticeDays: payload.cancellationNoticeDays }
        : {}),
      ...("internalNotes" in payload
        ? {
            internalNotes:
              payload.internalNotes === null || payload.internalNotes === undefined
                ? null
                : String(payload.internalNotes),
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