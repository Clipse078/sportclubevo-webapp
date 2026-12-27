import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  hasPermission: vi.fn(),
  listLegalEntitiesForPlatform: vi.fn(),
  listBillingBankAccountsForPlatform: vi.fn(),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/admin/commercial/billing/settings",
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

vi.mock("@/lib/billing/native-billing-service", () => ({
  listLegalEntitiesForPlatform: mocks.listLegalEntitiesForPlatform,
  listBillingBankAccountsForPlatform: mocks.listBillingBankAccountsForPlatform,
}));

vi.mock("@/components/admin/billing/NativeBillingCreateBankAccountDialog", () => ({
  default: ({ legalEntities }: { legalEntities: { key: string; label: string }[] }) => (
    <div data-testid="bank-account-dialog-trigger">
      {legalEntities.map((entity) => (
        <span key={entity.key}>{entity.label}</span>
      ))}
    </div>
  ),
}));

import { renderToStaticMarkup } from "react-dom/server";
import NativeBillingSettingsPage from "../page";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const platformLegalEntity = {
  id: "le-1",
  key: "fictional-billing-entity",
  displayName: "Fiktiver SCE-Rechtsträger",
  legalName: "Fiktive Test AG",
  entityType: "COMPANY",
  uid: null,
  vatId: null,
  defaultCurrency: "CHF",
  status: "ACTIVE",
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
  mocks.listLegalEntitiesForPlatform.mockResolvedValue([platformLegalEntity]);
  mocks.listBillingBankAccountsForPlatform.mockResolvedValue([]);
});

describe("Native billing settings page", () => {
  it("requires platform billing.view", async () => {
    await NativeBillingSettingsPage();
    expect(mocks.requirePermission).toHaveBeenCalledWith(PERMISSIONS.BILLING_VIEW);
  });

  it("still lists platform legal entities when bank account loading fails", async () => {
    mocks.listBillingBankAccountsForPlatform.mockRejectedValue(
      new Error("BillingBankAccount.qrrReferencePrefix does not exist"),
    );

    const page = await NativeBillingSettingsPage();
    const html = renderToStaticMarkup(page);

    expect(mocks.listLegalEntitiesForPlatform).toHaveBeenCalled();
    expect(mocks.listBillingBankAccountsForPlatform).toHaveBeenCalled();
    expect(html).toContain("Fiktiver SCE-Rechtsträger");
    expect(html).not.toContain(
      "Noch keine Rechtsträger für native SCE-Rechnungen erfasst.",
    );
    expect(html).toContain('data-testid="bank-account-dialog-trigger"');
  });

  it("loads legal entities and bank accounts independently on success", async () => {
    await NativeBillingSettingsPage();
    expect(mocks.listLegalEntitiesForPlatform).toHaveBeenCalled();
    expect(mocks.listBillingBankAccountsForPlatform).toHaveBeenCalled();
  });

  it("does not offer finance mutation controls to read-only viewers", async () => {
    mocks.hasPermission.mockReturnValue(false);
    const html = renderToStaticMarkup(await NativeBillingSettingsPage());
    expect(html).toContain("Fiktiver SCE-Rechtsträger");
    expect(html).not.toContain('data-testid="bank-account-dialog-trigger"');
    expect(html).not.toContain("Rechtsträger hinzufügen");
  });

  it("links legal entity rows to the detail page from settings", async () => {
    const page = await NativeBillingSettingsPage();
    const html = renderToStaticMarkup(page);

    expect(html).toContain(
      'href="/dashboard/admin/commercial/billing/settings/legal-entities/fictional-billing-entity"',
    );
    expect(html).toContain("Fiktiver SCE-Rechtsträger verwalten");
  });
});
