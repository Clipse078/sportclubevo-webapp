import { NextRequest, NextResponse } from "next/server";
import { permanentlyDeleteSponsor, setSponsorArchiveStatus, setSponsorChannelVisibility, SponsorLifecycleError } from "@/lib/sponsoring/sponsor-lifecycle";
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
    if ("channel" in body) {
      if(access.ctx.session?.user?.isImpersonating)return NextResponse.json({error:"Keine Berechtigung."},{status:403});
      if((body.channel!=="infoboard"&&body.channel!=="website")||typeof body.visible!=="boolean"||(typeof body.expected!=="boolean"&&!(body.channel==="infoboard"&&body.expected===null))||Object.keys(body).some(key=>!["channel","visible","expected"].includes(key)))return NextResponse.json({error:"Freigabe prüfen."},{status:400});
      const result=await setSponsorChannelVisibility({tenantId:access.ctx.tenantId,organisationId:id,actorUserId:access.ctx.session.user.id,channel:body.channel,visible:body.visible,expected:body.expected});
      return result?NextResponse.json({id:result.id}):NextResponse.json({error:"Sponsor nicht gefunden."},{status:404});
    }
    if (body.status !== undefined) {
      if (access.ctx.session?.user?.isImpersonating) return NextResponse.json({error:"Keine Berechtigung."},{status:403});
      if ((body.status!=="ACTIVE"&&body.status!=="INACTIVE") || (body.expectedStatus!=="ACTIVE"&&body.expectedStatus!=="INACTIVE") || Object.keys(body).some(key=>key!=="status"&&key!=="expectedStatus")) return NextResponse.json({error:"Status separat ändern. Bitte Seite neu laden."},{status:400});
      const result=await setSponsorArchiveStatus({tenantId:access.ctx.tenantId,organisationId:id,actorUserId:access.ctx.session.user.id,status:body.status,expectedStatus:body.expectedStatus});
      return result?NextResponse.json({id:result.id}):NextResponse.json({error:"Sponsor nicht gefunden."},{status:404});
    }
    const payload: {
      tenantId: string;
      organisationId: string;
      name?: string;
      expectedRevision?: unknown;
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

    if ("expectedRevision" in body) payload.expectedRevision = body.expectedRevision;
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
    if (body.name !== undefined) {
      if(typeof body.name!=="string")return NextResponse.json({error:"Name ist erforderlich."},{status:400});
      payload.name=body.name;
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
    if (error instanceof SponsorLifecycleError) return NextResponse.json({error:error.message},{status:error.status});
    if (error instanceof SponsorOrganisationValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
export async function DELETE(request:NextRequest,{params}:RouteContext){
 const access=await requireSponsorApiManage();
 if(!access.ok)return access.response;
 if(access.ctx.authorization?.canDeleteSponsorData!==true||access.ctx.session.user.isImpersonating)return NextResponse.json({error:"Nur Administratoren dürfen Sponsoren endgültig löschen."},{status:403});
 const {id}=await params;
 const body=await request.json().catch(()=>null);
 if(typeof body?.confirmation!=="string"||!body.confirmation)return NextResponse.json({error:"Sponsorname zur Bestätigung eingeben."},{status:400});
 try{
  const result=await permanentlyDeleteSponsor({tenantId:access.ctx.tenantId,organisationId:id,actorUserId:access.ctx.session.user.id,confirmation:body.confirmation});
  return result?NextResponse.json({id:result.id}):NextResponse.json({error:"Sponsor nicht gefunden."},{status:404});
 }catch(error){
  if(error instanceof SponsorLifecycleError)return NextResponse.json({error:error.message},{status:error.status});
  if(typeof error==="object"&&error!==null&&"code" in error&&error.code==="P2003")return NextResponse.json({error:"Verknüpfte Daten verhindern das Löschen. Der Sponsor bleibt archiviert."},{status:409});
  throw error;
 }
}
