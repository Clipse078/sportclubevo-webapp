// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SportProfileSettingsForm from "../SportProfileSettingsForm";
import { knownTenantSport } from "@/lib/tenant-runtime/sport-profile";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const field = () => screen.getByRole("combobox", { name: "Sportart des Vereins" });
const save = () => screen.getByRole("button", { name: "Sportprofil speichern" });

describe("club sport presentation", () => {
  const fetch = vi.fn<typeof globalThis.fetch>();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("previews football, basketball and a neutral facility without saving on selection", () => {
    const { container } = render(<SportProfileSettingsForm initialSport={null} />);
    expect(save()).toBeDisabled();
    expect(screen.getByText("Spielstätte")).toBeVisible();
    expect(screen.getByText("Sitzungszimmer")).toBeVisible();

    fireEvent.change(field(), { target: { value: "FOOTBALL" } });
    expect(screen.getByText("Fussballplatz")).toBeVisible();
    expect(container.querySelector('[data-sce-resource="pitch"]')).toBeInTheDocument();

    fireEvent.change(field(), { target: { value: "BASKETBALL" } });
    expect(screen.getByText("Basketballfeld")).toBeVisible();
    expect(container.querySelector('[data-sce-sport-icon="basketball-court"]')).toBeInTheDocument();
    expect(container.querySelector('[data-sce-resource="pitch"]')).not.toBeInTheDocument();

    fireEvent.change(field(), { target: { value: "MULTISPORT" } });
    expect(screen.getByText("Spielstätte")).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends one explicit change and remembers its confirmed value for a second edit", async () => {
    fetch.mockResolvedValueOnce(Response.json({ sportCategory: "BASKETBALL" }))
      .mockResolvedValueOnce(Response.json({ sportCategory: null }));
    render(<SportProfileSettingsForm initialSport="FOOTBALL" />);
    fireEvent.change(field(), { target: { value: "BASKETBALL" } });
    fireEvent.click(save());
    expect(await screen.findByRole("status")).toHaveTextContent("Sportprofil gespeichert.");
    expect(save()).toBeDisabled();
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/branding/sport-profile", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedSportCategory: "FOOTBALL", sportCategory: "BASKETBALL" }),
    });

    fireEvent.change(field(), { target: { value: "" } });
    fireEvent.click(save());
    await screen.findByRole("status");
    expect(fetch.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({
      expectedSportCategory: "BASKETBALL", sportCategory: null,
    }));
  });

  it("shows an accessible conflict and refreshes only on request", async () => {
    fetch.mockResolvedValueOnce(new Response(null, { status: 409 }));
    render(<SportProfileSettingsForm initialSport="FOOTBALL" />);
    fireEvent.change(field(), { target: { value: "TENNIS" } });
    fireEvent.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("Das Vereinsprofil wurde geändert.");
    expect(save()).toBeDisabled();
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Neu laden" }));
    expect(refresh).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("keeps unfamiliar existing options readable without selecting football by default", () => {
    render(<SportProfileSettingsForm initialSport="Legacy local entry" />);
    expect(screen.getByRole("option", { name: "Bisherige Angabe", selected: true })).toBeVisible();
    expect(screen.getByText("Spielstätte")).toBeVisible();
    expect(save()).toBeDisabled();
    expect(knownTenantSport(" basketball ")).toBe("BASKETBALL");
    expect(knownTenantSport("Other basketball club")).toBeNull();
  });
});
