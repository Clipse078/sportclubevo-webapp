/**
 * @vitest-environment jsdom
 */

import { PlanningResourcePicker } from "../PlanningResourcePicker";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  FacilityResourceIdentity,
  resolveFacilityResourceVisualKind,
  SoccerPitchLineIcon,
} from "../FacilityResourceIdentity";

describe("resolveFacilityResourceVisualKind", () => {
  it("maps pitch resources and indoor halls", () => {
    expect(resolveFacilityResourceVisualKind("FULL_PITCH", "PITCH")).toBe("pitch");
    expect(resolveFacilityResourceVisualKind("HALF_PITCH", "PITCH")).toBe("pitch");
    expect(resolveFacilityResourceVisualKind("FULL_PITCH", "INDOOR_HALL")).toBe("hall");
    expect(resolveFacilityResourceVisualKind("DRESSING_ROOM")).toBe("dressing_room");
  });
});

describe("FacilityResourceIdentity", () => {
  it("renders name, subtitle, and availability", () => {
    render(
      <FacilityResourceIdentity
        name="Kunstrasen 2"
        resourceType="FULL_PITCH"
        facilityType="PITCH"
        subtitle="Spielfeld"
        availability="FREE"
      />,
    );
    expect(screen.getByText("Kunstrasen 2")).toBeInTheDocument();
    expect(screen.getByText("Frei")).toBeInTheDocument();
  });

  it("exposes accessible pitch icon title when provided", () => {
    render(<SoccerPitchLineIcon title="Spielfeld" />);
    expect(screen.getByTitle("Spielfeld")).toBeInTheDocument();
  });
});

describe("pitch and venue icons", () => {
  it("uses Touchline for a pitch and keeps halls and dressing rooms distinct", () => {
    const { container } = render(<>
      <FacilityResourceIdentity name="Platz" resourceType="HALF_PITCH" />
      <FacilityResourceIdentity name="Halle" resourceType="FULL_PITCH" facilityType="INDOOR_HALL" />
      <FacilityResourceIdentity name="Kabine" resourceType="DRESSING_ROOM" />
    </>);
    expect(container.querySelectorAll('[data-sce-resource="pitch"]')).toHaveLength(1);
  });
  it("marks venue selection once and leaves room selectors alone", () => {
    const props = { title: "Auswahl", facilityGroups: [], selectedResourceIds: new Set<string>(), onSelect: () => {} };
    const { container, rerender } = render(<PlanningResourcePicker {...props} kind="pitch_hall" />);
    expect(container.querySelector('[data-sce-resource="venue"]')).toHaveAttribute("aria-hidden", "true");
    rerender(<PlanningResourcePicker {...props} kind="dressing_room" />);
    expect(container.querySelector('[data-sce-resource]')).toBeNull();
  });
});
