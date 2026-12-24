import { NextRequest, NextResponse } from "next/server";
import {
  createSponsorOrganisation,
  listSponsorOrganisationsForTenant,
  SponsorOrganisationValidationError,
} from "@/lib/sponsoring/sponsor-organisation-service";
import {
  requireSponsorApiManage,
  requireSponsorApiView,
} from "@/lib/sponsoring/sponsor-api-access";

export async function GET() {
  const access = await requireSponsorApiView();
  if (!access.ok) {
    return access.response;
  }

  const organisations = await listSponsorOrganisationsForTenant(access.ctx.tenantId);
  return NextResponse.json({ organisations });
}

export async function POST(request: NextRequest) {
  const access = await requireSponsorApiManage();
  if (!access.ok) {
    return access.response;
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const created = await createSponsorOrganisation({
      tenantId: access.ctx.tenantId,
      name: String(body.name ?? ""),
      labels: body.labels,
      websiteUrl: body.websiteUrl,
      companyStreet: body.companyStreet,
      companyPostalCode: body.companyPostalCode,
      companyCity: body.companyCity,
      companyCountry: body.companyCountry,
      companyPhone: body.companyPhone,
      companyEmail: body.companyEmail,
      invoiceAddress: body.invoiceAddress,
      invoiceBillingAddress: body.invoiceBillingAddress,
      invoiceAddressSameAsCompany: body.invoiceAddressSameAsCompany,
      invoiceEmail: body.invoiceEmail,
      status: body.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
      categoryId:
        body.categoryId === null || body.categoryId === undefined
          ? null
          : String(body.categoryId),
      notes:
        body.notes === null || body.notes === undefined
          ? null
          : String(body.notes),
    });
    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (error) {
    if (error instanceof SponsorOrganisationValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}