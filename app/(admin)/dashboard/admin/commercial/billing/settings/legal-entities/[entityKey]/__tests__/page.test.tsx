import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  hasPermission: vi.fn(),
  findLegalEntityByKey: vi.fn(),
  notFound: vi.fn(),
}));

// The async server tab entry resolves platform authority separately; this
// page-level test does not execute nested RSCs or contact a database.
vi.mock("@/components/admin/billing/shell/BillingWorkspaceTabs", () => ({
  default: () => <nav aria-label="Abrechnung" />,
}));

vi.mock("@/lib/permissions/require-permission", () => ({
  requirePermission: mocks.requirePermission,
}));

vi.mock("@/lib/permissions/has-permission", () => ({
  hasPermission: mocks.hasPermission,
}));

vi.mock("@/lib/billing/native-billing-repository", () => ({
  findLegalEntityByKey: mocks.findLegalEntityByKey,
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  notFound: mocks.notFound,
  usePathname: () => "/dashboard/admin/commercial/billing/settings/legal-entities/fictional-billing-entity",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/components/admin/billing/NativeBillingDeleteLegalEntityButton", () => ({
  default: ({ entityKey }: { entityKey: string }) => (
    <div data-testid="delete-legal-entity">{entityKey}</div>
  ),
}));

import NativeBillingLegalEntityDetailPage from "../page";

const sampleEntity = {
  id: "le-1",
  key: "fictional-billing-entity",
  displayName: "Fiktiver SCE-Rechtsträger",
  legalName: "Fiktive Test AG",
  entityType: "COMPANY" as const,
  uid: null,
  vatId: null,
  defaultCurrency: "CHF",
  status: "ACTIVE" as const,
  addressLine1: "Musterstrasse 1",
  houseNumber: null,
  postalCode: "0000",
  city: "Testort",
  countryCode: "CH",
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePermission.mockResolvedValue({ user: { id: "platform-admin" } });
  mocks.hasPermission.mockReturnValue(true);
  mocks.findLegalEntityByKey.mockResolvedValue(sampleEntity);
});

describe("Native billing legal entity detail page", () => {
  it("requires billing.view for detail access", async () => {
    await NativeBillingLegalEntityDetailPage({
      params: Promise.resolve({ entityKey: sampleEntity.key }),
    });
    expect(mocks.requirePermission).toHaveBeenCalledWith(PERMISSIONS.BILLING_VIEW);
  });

  it("shows Gefahrenzone delete affordance only with billing.manage", async () => {
    mocks.hasPermission.mockReturnValue(true);
    const managePage = await NativeBillingLegalEntityDetailPage({
      params: Promise.resolve({ entityKey: sampleEntity.key }),
    });
    const manageHtml = renderToStaticMarkup(managePage);
    expect(manageHtml).toContain("Gefahrenzone");
    expect(manageHtml).toContain('data-testid="delete-legal-entity"');

    mocks.hasPermission.mockReturnValue(false);
    const viewPage = await NativeBillingLegalEntityDetailPage({
      params: Promise.resolve({ entityKey: sampleEntity.key }),
    });
    const viewHtml = renderToStaticMarkup(viewPage);
    expect(viewHtml).not.toContain("Gefahrenzone");
    expect(viewHtml).not.toContain('data-testid="delete-legal-entity"');
  });

  it("links back to billing settings", async () => {
    const page = await NativeBillingLegalEntityDetailPage({
      params: Promise.resolve({ entityKey: sampleEntity.key }),
    });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('href="/dashboard/admin/commercial/billing/settings"');
  });
});
