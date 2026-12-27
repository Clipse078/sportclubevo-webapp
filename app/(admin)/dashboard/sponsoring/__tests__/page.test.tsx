// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type {} from "@testing-library/jest-dom/vitest";

const mocks = vi.hoisted(() => ({
  requireSponsorRouteAccess: vi.fn(),
  listSponsorOrganisationsForTenant: vi.fn(),
  listSponsorLabelColorsForTenant: vi.fn(),
  resolveCampaignAuthorization: vi.fn(),
  readDeals: vi.fn(),
}));

vi.mock("@/lib/sponsoring/sponsor-route-access", () => ({
  requireSponsorRouteAccess: mocks.requireSponsorRouteAccess,
}));
vi.mock("@/lib/sponsoring/sponsor-organisation-service", () => ({
  listSponsorOrganisationsForTenant: mocks.listSponsorOrganisationsForTenant,
  listSponsorLabelColorsForTenant: mocks.listSponsorLabelColorsForTenant,
}));

vi.mock("@/lib/communication/campaign/campaign-authorization", () => ({
  resolveCampaignAuthorization: mocks.resolveCampaignAuthorization,
}));
vi.mock("@/lib/sponsoring/engagements/read", () => ({
  readDeals: mocks.readDeals,
}));

import SponsoringPage from "../page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listSponsorLabelColorsForTenant.mockResolvedValue({});
  mocks.resolveCampaignAuthorization.mockResolvedValue({ canSend: false });
  mocks.readDeals.mockResolvedValue([]);
  mocks.requireSponsorRouteAccess.mockResolvedValue({
    userId: "user-1",
    tenant: { id: "tenant-1", key: "fc-allschwil", name: "FC Allschwil" },
    authorization: { canViewSponsorData: true, canSelectSponsorAudience: true, canManageSponsorData: true },
  });
});

describe("Sponsoring organisations list page", () => {
  it("renders empty state when no organisations exist", async () => {
    mocks.listSponsorOrganisationsForTenant.mockResolvedValue([]);
    render(await SponsoringPage());

    expect(screen.getByRole("heading", { level: 1, name: "Sponsoring" })).toBeInTheDocument();
    expect(mocks.listSponsorLabelColorsForTenant).toHaveBeenCalledWith("tenant-1");
    expect(mocks.readDeals).toHaveBeenCalledWith("tenant-1");
    expect(mocks.resolveCampaignAuthorization).toHaveBeenCalledWith({ tenantId: "tenant-1", tenantKey: "fc-allschwil", userId: "user-1" });
    expect(screen.getByText("Noch keine Sponsoren")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ersten Sponsor anlegen" })).toHaveAttribute(
      "href",
      "/dashboard/sponsoring/new",
    );
  });

  it("lists organisations with detail links", async () => {
    mocks.listSponsorOrganisationsForTenant.mockResolvedValue([
      {
        id: "org-1",
        name: "Müller AG",
        logoUrl: "/sponsor.png",
        status: "ACTIVE",
        categoryId: null,
        category: null,
        _count: { contacts: 2 },
        updatedAt: new Date(),
      },
    ]);
    render(await SponsoringPage());

    const link = screen.getByRole("link", { name: /Müller AG/i });
    expect(link).toHaveAttribute("href", "/dashboard/sponsoring/org-1");
    expect(link.querySelector("img")).toHaveAttribute("src", "/sponsor.png");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "missing" } });
    expect(screen.queryByText("Müller AG")).toBeNull();
    fireEvent.click(screen.getByText("Filter zurücksetzen"));
    expect(screen.getByText("Müller AG")).toBeInTheDocument();
  });
});
it("only offers the direct new-contact action to managers", async () => {
  mocks.listSponsorOrganisationsForTenant.mockResolvedValue([
    { id:"org-a", name:"Test AG", status:"ACTIVE", logoUrl:null, category:null, _count:{ contacts:0 } },
  ]);
  const ui = render(await SponsoringPage());
  expect(screen.getByRole("link", { name:/Kontakt hinzufügen für Test AG/ })).toHaveAttribute("href","/dashboard/sponsoring/org-a#neuer-kontakt");
  mocks.requireSponsorRouteAccess.mockResolvedValueOnce({
    tenant:{id:"tenant-1"}, authorization:{canViewSponsorData:true, canManageSponsorData:false}
  });
  mocks.readDeals.mockClear();
  mocks.resolveCampaignAuthorization.mockClear();
  ui.rerender(await SponsoringPage());
  expect(mocks.readDeals).not.toHaveBeenCalled();
  expect(mocks.resolveCampaignAuthorization).not.toHaveBeenCalled();
  expect(screen.queryByRole("link", { name:/Kontakt hinzufügen/ })).toBeNull();
  expect(screen.getByText("Kein aktiver Kontakt")).toBeTruthy();
});

it("combines category, status and search and clears all three filters", async () => {
  mocks.listSponsorOrganisationsForTenant.mockResolvedValue([
    { id:"a", name:"Beispiel AG", status:"ACTIVE", logoUrl:null, category:{name:"Gold"}, _count:{ contacts:0 } },
    { id:"b", name:"Beispiel GmbH", status:"ACTIVE", logoUrl:null, category:{name:"Silber"}, _count:{ contacts:1 } },
    { id:"c", name:"Archiv", status:"INACTIVE", logoUrl:null, category:{name:"Gold"}, _count:{ contacts:0 } },
  ]);
  const ui = render(await SponsoringPage());
  fireEvent.change(screen.getByLabelText("Kategorie"), { target: { value:"Gold" } });
  fireEvent.change(screen.getByLabelText("Sponsoren filtern"), { target: { value:"logo" } });
  expect(screen.getByRole("link", {name:"Logo hinzufügen für Beispiel AG"})).toHaveAttribute("href","/dashboard/sponsoring/a#sponsor-logo");
  expect(within(screen.getByLabelText("Sponsorenverzeichnis")).getAllByRole("listitem")).toHaveLength(1);
  mocks.requireSponsorRouteAccess.mockResolvedValueOnce({
    tenant:{id:"tenant-1"}, authorization:{canViewSponsorData:true, canManageSponsorData:false}
  });
  mocks.readDeals.mockClear();
  mocks.resolveCampaignAuthorization.mockClear();
  ui.rerender(await SponsoringPage());
  expect(mocks.readDeals).not.toHaveBeenCalled();
  expect(mocks.resolveCampaignAuthorization).not.toHaveBeenCalled();
  expect(screen.queryByRole("link", {name:/Logo hinzufügen/})).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target:{value:"xyz"} });
  fireEvent.click(screen.getByText("Filter zurücksetzen"));
  expect(within(screen.getByLabelText("Sponsorenverzeichnis")).getAllByRole("listitem")).toHaveLength(2);
  fireEvent.change(screen.getByLabelText("Sponsoren filtern"), { target: { value:"all" } });
  expect(within(screen.getByLabelText("Sponsorenverzeichnis")).getAllByRole("listitem")).toHaveLength(3);
});

it("defers distant logos and immediately loads a filtered match", async () => {
  mocks.listSponsorOrganisationsForTenant.mockResolvedValue(
    Array.from({ length: 40 }, (_, i) => ({
      id: "s" + i, name: "Partner " + i, logoUrl: "/logo-" + i + ".png",
      status: "ACTIVE", category: null, _count: { contacts: 1 },
    })),
  );
  const { container } = render(await SponsoringPage());
  const logos = container.querySelectorAll("li a img");
  expect(logos).toHaveLength(24);
  expect(logos[0]).not.toHaveAttribute("loading", "lazy");
  expect(logos[23]).toHaveAttribute("loading", "lazy");
  fireEvent.click(screen.getByRole("button", { name: "Weitere Sponsoren anzeigen" }));
  expect(container.querySelectorAll("li a img")).toHaveLength(40);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "PARTNER 39" } });
  const result = screen.getByRole("link", { name: /Partner 39/ });
  expect(result.querySelector("img")).not.toHaveAttribute("loading", "lazy");
  expect(result.querySelector("img")).toHaveAttribute("src", "/logo-39.png");
});
