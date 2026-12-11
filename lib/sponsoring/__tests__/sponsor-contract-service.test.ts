import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sponsorOrganisationFindFirst: vi.fn(),
  sponsorContractFindMany: vi.fn(),
  sponsorContractFindFirst: vi.fn(),
  sponsorContractCreate: vi.fn(),
  sponsorContractUpdate: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    sponsorOrganisation: { findFirst: mocks.sponsorOrganisationFindFirst },
    sponsorContract: {
      findMany: mocks.sponsorContractFindMany,
      findFirst: mocks.sponsorContractFindFirst,
      create: mocks.sponsorContractCreate,
      update: mocks.sponsorContractUpdate,
    },
  },
}));

import {
  createSponsorContract,
  SponsorContractValidationError,
  updateSponsorContract,
} from "@/lib/sponsoring/sponsor-contract-service";

const TENANT = "tenant-1";
const ORG = "org-1";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sponsorOrganisationFindFirst.mockResolvedValue({ id: ORG, name: "Sponsor" });
});

describe("sponsor contract service validation", () => {
  it("rejects end date before start date on create", async () => {
    await expect(
      createSponsorContract({
        tenantId: TENANT,
        sponsorOrganisationId: ORG,
        startDate: "2026-06-01",
        endDate: "2026-01-01",
      }),
    ).rejects.toBeInstanceOf(SponsorContractValidationError);
  });

  it("rejects negative cancellation notice days", async () => {
    await expect(
      createSponsorContract({
        tenantId: TENANT,
        sponsorOrganisationId: ORG,
        startDate: "2026-01-01",
        cancellationNoticeDays: -1,
      }),
    ).rejects.toBeInstanceOf(SponsorContractValidationError);
  });

  it("rejects fractional cancellation notice days", async () => {
    await expect(
      createSponsorContract({
        tenantId: TENANT,
        sponsorOrganisationId: ORG,
        startDate: "2026-01-01",
        cancellationNoticeDays: 30.5,
      }),
    ).rejects.toBeInstanceOf(SponsorContractValidationError);
  });

  it("creates contract for tenant-owned organisation", async () => {
    mocks.sponsorContractCreate.mockResolvedValueOnce({ id: "contract-1" });
    const created = await createSponsorContract({
      tenantId: TENANT,
      sponsorOrganisationId: ORG,
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      cancellationNoticeDays: 90,
      status: "ACTIVE",
    });
    expect(created?.id).toBe("contract-1");
    expect(mocks.sponsorContractCreate).toHaveBeenCalled();
  });

  it("returns null when organisation missing for tenant", async () => {
    mocks.sponsorOrganisationFindFirst.mockResolvedValueOnce(null);
    const created = await createSponsorContract({
      tenantId: TENANT,
      sponsorOrganisationId: ORG,
      startDate: "2026-01-01",
    });
    expect(created).toBeNull();
  });

  it("returns null when updating contract under wrong sponsor", async () => {
    mocks.sponsorContractFindFirst.mockResolvedValueOnce(null);
    const updated = await updateSponsorContract({
      tenantId: TENANT,
      sponsorOrganisationId: ORG,
      contractId: "contract-x",
      status: "ACTIVE",
    });
    expect(updated).toBeNull();
  });
});