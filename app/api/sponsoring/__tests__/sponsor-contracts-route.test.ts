import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireSponsorApiView: vi.fn(),
  requireSponsorApiManage: vi.fn(),
  listSponsorContractsForOrganisation: vi.fn(),
  createSponsorContract: vi.fn(),
  resolveTenantSponsorContract: vi.fn(),
  updateSponsorContract: vi.fn(),
}));

vi.mock("@/lib/sponsoring/sponsor-api-access", () => ({
  requireSponsorApiView: mocks.requireSponsorApiView,
  requireSponsorApiManage: mocks.requireSponsorApiManage,
}));

vi.mock("@/lib/sponsoring/sponsor-contract-service", () => ({
  listSponsorContractsForOrganisation: mocks.listSponsorContractsForOrganisation,
  createSponsorContract: mocks.createSponsorContract,
  resolveTenantSponsorContract: mocks.resolveTenantSponsorContract,
  updateSponsorContract: mocks.updateSponsorContract,
  SponsorContractValidationError: class SponsorContractValidationError extends Error {},
}));

import { GET as listContracts, POST as createContract } from "@/app/api/sponsoring/organisations/[id]/contracts/route";
import {
  GET as getContract,
  PATCH as patchContract,
} from "@/app/api/sponsoring/organisations/[id]/contracts/[contractId]/route";

const TENANT_ID = "tenant-001";
const ORG_A = "org-a";
const CONTRACT_A = "contract-a";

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

describe("sponsoring contracts API", () => {
  it("rejects list without sponsor view access", async () => {
    mocks.requireSponsorApiView.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });
    const res = await listContracts(new NextRequest("http://localhost"), {
      params: Promise.resolve({ id: ORG_A }),
    });
    expect(res.status).toBe(403);
  });

  it("lists contracts for viewer", async () => {
    mocks.requireSponsorApiView.mockResolvedValue(viewCtx());
    mocks.listSponsorContractsForOrganisation.mockResolvedValue([
      { id: CONTRACT_A, status: "ACTIVE", startDate: "2026-01-01", endDate: null },
    ]);
    const res = await listContracts(new NextRequest("http://localhost"), {
      params: Promise.resolve({ id: ORG_A }),
    });
    expect(res.status).toBe(200);
    expect(mocks.listSponsorContractsForOrganisation).toHaveBeenCalledWith(TENANT_ID, ORG_A);
  });

  it("rejects create without manage permission", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });
    const res = await createContract(
      new NextRequest("http://localhost", {
        method: "POST",
        body: JSON.stringify({ startDate: "2026-01-01" }),
      }),
      { params: Promise.resolve({ id: ORG_A }) },
    );
    expect(res.status).toBe(403);
  });

  it("rejects mismatched organisation id in create body", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue(manageCtx());
    const res = await createContract(
      new NextRequest("http://localhost", {
        method: "POST",
        body: JSON.stringify({ startDate: "2026-01-01", sponsorOrganisationId: "other-org" }),
      }),
      { params: Promise.resolve({ id: ORG_A }) },
    );
    expect(res.status).toBe(400);
  });

  it("creates contract with manage permission", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue(manageCtx());
    mocks.createSponsorContract.mockResolvedValue({ id: CONTRACT_A });
    const res = await createContract(
      new NextRequest("http://localhost", {
        method: "POST",
        body: JSON.stringify({ startDate: "2026-01-01", status: "DRAFT" }),
      }),
      { params: Promise.resolve({ id: ORG_A }) },
    );
    expect(res.status).toBe(201);
  });

  it("returns 404 when contract not owned by sponsor in path", async () => {
    mocks.requireSponsorApiView.mockResolvedValue(viewCtx());
    mocks.resolveTenantSponsorContract.mockResolvedValue(null);
    const res = await getContract(new NextRequest("http://localhost"), {
      params: Promise.resolve({ id: ORG_A, contractId: CONTRACT_A }),
    });
    expect(res.status).toBe(404);
  });

  it("rejects patch with mismatched organisation id", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue(manageCtx());
    const res = await patchContract(
      new NextRequest("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ sponsorOrganisationId: "other-org" }),
      }),
      { params: Promise.resolve({ id: ORG_A, contractId: CONTRACT_A }) },
    );
    expect(res.status).toBe(400);
  });

  it("updates contract with manage permission", async () => {
    mocks.requireSponsorApiManage.mockResolvedValue(manageCtx());
    mocks.updateSponsorContract.mockResolvedValue({ id: CONTRACT_A });
    const res = await patchContract(
      new NextRequest("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ status: "ACTIVE" }),
      }),
      { params: Promise.resolve({ id: ORG_A, contractId: CONTRACT_A }) },
    );
    expect(res.status).toBe(200);
    expect(mocks.updateSponsorContract).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: TENANT_ID, sponsorOrganisationId: ORG_A, contractId: CONTRACT_A }),
    );
  });
});