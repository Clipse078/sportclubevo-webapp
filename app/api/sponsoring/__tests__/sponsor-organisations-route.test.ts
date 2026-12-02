import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireSponsorApiView: vi.fn(),
  requireSponsorApiManage: vi.fn(),
  listSponsorOrganisationsForTenant: vi.fn(),
  createSponsorOrganisation: vi.fn(),
  getSponsorOrganisationDetail: vi.fn(),
  updateSponsorOrganisation: vi.fn(),
  createSponsorContact: vi.fn(),
  resolveTenantSponsorContact: vi.fn(),
  updateSponsorContact: vi.fn(),
}));

vi.mock("@/lib/sponsoring/sponsor-api-access", () => ({
  requireSponsorApiView: mocks.requireSponsorApiView,
  requireSponsorApiManage: mocks.requireSponsorApiManage,
}));
vi.mock("@/lib/sponsoring/sponsor-organisation-service", () => ({
  listSponsorOrganisationsForTenant: mocks.listSponsorOrganisationsForTenant,
  createSponsorOrganisation: mocks.createSponsorOrganisation,
  getSponsorOrganisationDetail: mocks.getSponsorOrganisationDetail,
  updateSponsorOrganisation: mocks.updateSponsorOrganisation,
  createSponsorContact: mocks.createSponsorContact,
  resolveTenantSponsorContact: mocks.resolveTenantSponsorContact,
  updateSponsorContact: mocks.updateSponsorContact,
  SponsorOrganisationValidationError: class SponsorOrganisationValidationError extends Error {},
}));

import { GET as listOrgs, POST as createOrg } from "@/app/api/sponsoring/organisations/route";
import { GET as getOrg, PATCH as patchOrg } from "@/app/api/sponsoring/organisations/[id]/route";
import { POST as createContact } from "@/app/api/sponsoring/organisations/[id]/contacts/route";
import { PATCH as patchContact } from "@/app/api/sponsoring/organisations/[id]/contacts/[contactId]/route";

const TENANT_ID = "tenant-001";
const ORG_A = "org-a";
const ORG_B = "org-b";
const CONTACT_A = "contact-a";

function viewCtx() {
  return {
    ok: true as const,
    ctx: {
      session: { user: { id: "actor" } },
      tenantId: TENANT_ID,
      tenantKey: "fc-allschwil",
      authorization: {
        canViewSponsorData: true,
        canSelectSponsorAudience: true,
        canManageSponsorData: false,
      },
    },
  };
}

function manageCtx() {
  return {
    ok: true as const,
    ctx: {
      ...viewCtx().ctx,
      authorization: {
        canViewSponsorData: true,
        canSelectSponsorAudience: true,
        canManageSponsorData: true,
      },
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("sponsoring organisations API", () => {
  it("rejects list for viewers without sponsor access", async () => {
    mocks.requireSponsorApiView.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });
    const res = await listOrgs();
    expect(res.status).toBe(403);
  });

  it("lists organisations for authorized viewer", async () => {
    mocks.requireSponsorApiView.mockResolvedValue(viewCtx());
    mocks.listSponsorOrganisationsForTenant.mockResolvedValue([{ id: ORG_A, name: "Müller AG" }]);
    const res = await listOrgs();
    expect(res.status).toBe(200);
    expect(mocks.listSponsorOrganisationsForTenant).toHaveBeenCalledWith(TENANT_ID);
  });

  it("rejects create without manage permission", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });
    const res = await createOrg(
      new NextRequest("http://localhost/api/sponsoring/organisations", {
        method: "POST",
        body: JSON.stringify({ name: "Neu" }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("creates organisation and returns id", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue(manageCtx());
    mocks.createSponsorOrganisation.mockResolvedValue({ id: ORG_A });
    const res = await createOrg(
      new NextRequest("http://localhost/api/sponsoring/organisations", {
        method: "POST",
        body: JSON.stringify({ name: "Müller AG" }),
      }),
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe(ORG_A);
  });

  it("returns 404 for cross-tenant organisation read", async () => {
    mocks.requireSponsorApiView.mockResolvedValue(viewCtx());
    mocks.getSponsorOrganisationDetail.mockResolvedValue(null);
    const res = await getOrg(new NextRequest("http://x"), {
      params: Promise.resolve({ id: "foreign-org" }),
    });
    expect(res.status).toBe(404);
  });

  it("returns 404 for cross-tenant organisation update", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue(manageCtx());
    mocks.updateSponsorOrganisation.mockResolvedValue(null);
    const res = await patchOrg(
      new NextRequest("http://x", { method: "PATCH", body: JSON.stringify({ name: "X" }) }),
      { params: Promise.resolve({ id: "foreign-org" }) },
    );
    expect(res.status).toBe(404);
  });

  it("rejects contact create when body organisation disagrees with route", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue(manageCtx());
    const res = await createContact(
      new NextRequest("http://x", {
        method: "POST",
        body: JSON.stringify({
          sponsorOrganisationId: ORG_B,
          firstName: "Max",
          lastName: "Muster",
        }),
      }),
      { params: Promise.resolve({ id: ORG_A }) },
    );
    expect(res.status).toBe(400);
    expect(mocks.createSponsorContact).not.toHaveBeenCalled();
  });

  it("rejects nested contact update when contact belongs to another organisation", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue(manageCtx());
    mocks.updateSponsorContact.mockResolvedValue(null);
    const res = await patchContact(
      new NextRequest("http://x", { method: "PATCH", body: JSON.stringify({ firstName: "Max" }) }),
      { params: Promise.resolve({ id: ORG_A, contactId: CONTACT_A }) },
    );
    expect(res.status).toBe(404);
    expect(mocks.updateSponsorContact).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT_ID,
        sponsorOrganisationId: ORG_A,
        contactId: CONTACT_A,
      }),
    );
  });
});