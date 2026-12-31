// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import FacilitiesAdminPanel from "../FacilitiesAdminPanel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const fixtures = [
  {
    id: "sample-ground", name: "Spielfeld Nord", type: "PITCH", status: "ACTIVE", sortOrder: 1,
    resources: [
      { id: "sample-field", name: "Feld Nord", type: "FULL_PITCH", code: "F", status: "ACTIVE", sortOrder: 1 },
      { id: "sample-half", name: "Feldhälfte Nord", type: "HALF_PITCH", code: "H", status: "ACTIVE", sortOrder: 2 },
      { id: "sample-locker", name: "Garderobe Nord", type: "DRESSING_ROOM", code: "G", status: "ACTIVE", sortOrder: 3 },
    ],
  },
  {
    id: "sample-hall", name: "Vereinshaus", type: "INDOOR_HALL", status: "ACTIVE", sortOrder: 2,
    resources: [
      { id: "sample-room", name: "Besprechungsraum", type: "OTHER", code: "B", status: "ACTIVE", sortOrder: 1 },
    ],
  },
] satisfies React.ComponentProps<typeof FacilitiesAdminPanel>["initialFacilities"];

describe("sport-aware facilities presentation", () => {
  it("uses a green pitch for football fields, keeps other resources neutral and retains collapse controls", () => {
    const { container } = render(
      <FacilitiesAdminPanel initialFacilities={fixtures} tenantId="local-alpha" sportProfile="FOOTBALL" canManage={false} canDelete={false} />,
    );

    expect(container.querySelectorAll('[data-sce-resource="pitch"]')).toHaveLength(3);
    for (const label of ["Garderobe Nord", "Besprechungsraum"]) {
      const row = screen.getByText(label).closest('[data-testid="facility-resource-row"]');
      expect(row?.querySelector('[data-sce-resource="pitch"]')).toBeNull();
      expect(row?.querySelector("svg[aria-hidden=true]")).toBeInTheDocument();
    }
    const group = screen.getByRole("button", { name: "Spielfeld Nord · Ressourcen" });
    expect(group).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(group);
    expect(group).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Feld Nord")).not.toBeVisible();
    expect(screen.queryByRole("button", { name: "Aktionen für Spielfeld Nord" })).not.toBeInTheDocument();
  });

  it.each([
    {sportProfile:"VOLLEYBALL" as const,glyph:"volleyball-court"},
    {sportProfile:"HOCKEY" as const,glyph:"hockey-rink"},
    {sportProfile:"HANDBALL" as const,glyph:"handball-court"},
    {sportProfile:"TENNIS" as const,glyph:"tennis-court"},
  ])("uses the specific $sportProfile venue only for playing fields",({sportProfile,glyph})=>{
    const {container}=render(<FacilitiesAdminPanel initialFacilities={fixtures} tenantId="local-alpha" sportProfile={sportProfile} canManage={false} canDelete={false}/>);
    expect(container.querySelectorAll(`[data-sce-sport-icon="${glyph}"]`)).toHaveLength(3);
    for(const label of ["Garderobe Nord","Besprechungsraum"]){const row=screen.getByText(label).closest('[data-testid="facility-resource-row"]');expect(row?.querySelector(`[data-sce-sport-icon="${glyph}"]`)).toBeNull();}
  });
  it.each([
    { sportProfile: "BASKETBALL" as const, courtCount: 3 },
    { sportProfile: "MULTISPORT" as const, courtCount: 0 },
    { sportProfile: null, courtCount: 0 },
  ])("uses the selected court or neutral artwork for $sportProfile", ({ sportProfile, courtCount }) => {
    const { container } = render(
      <FacilitiesAdminPanel initialFacilities={fixtures} tenantId="local-alpha" sportProfile={sportProfile} canManage={false} canDelete={false} />,
    );
    expect(container.querySelectorAll('[data-sce-resource="pitch"]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-sce-sport-icon="basketball-court"]')).toHaveLength(courtCount);
    expect(screen.getByText("Feld Nord")).toBeVisible();
  });
});
