import { NextRequest, NextResponse } from "next/server";
import {
  getSponsorOrganisationDetail,
  SponsorOrganisationValidationError,
  updateSponsorOrganisation,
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

  return NextResponse.json({ organisation });
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const access = await requireSponsorApiManage();
  if (!access.ok) {
    return access.response;
  }

  const { id } = await params;

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const payload: {
      tenantId: string;
      organisationId: string;
      name?: string;
      status?: "ACTIVE" | "INACTIVE";
      categoryId?: string | null;
      notes?: string | null;
      labels?: unknown;
      labelColorChanges?: unknown;
      websiteUrl?: unknown;
      companyStreet?: unknown;
      companyPostalCode?: unknown;
      companyCity?: unknown;
      companyCountry?: unknown;
      companyPhone?: unknown;
      companyEmail?: unknown;
      invoiceAddress?: unknown;
      invoiceBillingAddress?: unknown;
      invoiceAddressSameAsCompany?: unknown;
      invoiceEmail?: unknown;
    } = {
      tenantId: access.ctx.tenantId,
      organisationId: id,
    };

    if ("labels" in body) payload.labels = body.labels;
    if ("labelColorChanges" in body) payload.labelColorChanges = body.labelColorChanges;
    if ("websiteUrl" in body) payload.websiteUrl = body.websiteUrl;
    if ("companyStreet" in body) payload.companyStreet = body.companyStreet;
    if ("companyPostalCode" in body) payload.companyPostalCode = body.companyPostalCode;
    if ("companyCity" in body) payload.companyCity = body.companyCity;
    if ("companyCountry" in body) payload.companyCountry = body.companyCountry;
    if ("companyPhone" in body) payload.companyPhone = body.companyPhone;
    if ("companyEmail" in body) payload.companyEmail = body.companyEmail;
    if ("invoiceAddress" in body) payload.invoiceAddress = body.invoiceAddress;
    if ("invoiceBillingAddress" in body) payload.invoiceBillingAddress = body.invoiceBillingAddress;
    if ("invoiceAddressSameAsCompany" in body) payload.invoiceAddressSameAsCompany = body.invoiceAddressSameAsCompany;
    if ("invoiceEmail" in body) payload.invoiceEmail = body.invoiceEmail;
    if (body.name !== undefined) payload.name = String(body.name);
    if (body.status === "ACTIVE" || body.status === "INACTIVE") {
      payload.status = body.status;
    }
    if ("categoryId" in body) {
      payload.categoryId =
        body.categoryId === null || body.categoryId === undefined
          ? null
          : String(body.categoryId);
    }
    if ("notes" in body) {
      payload.notes =
        body.notes === null || body.notes === undefined ? null : String(body.notes);
    }

    const updated = await updateSponsorOrganisation(payload);
    if (!updated) {
      return NextResponse.json({ error: "Sponsor nicht gefunden." }, { status: 404 });
    }

    return NextResponse.json({ id: updated.id });
  } catch (error) {
    if (error instanceof SponsorOrganisationValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}