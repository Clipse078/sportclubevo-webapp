// @vitest-environment jsdom

import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { parseMeetingLocation, serializeMeetingLocation } from "@/lib/meetings/meeting-presence-location";
import { MeetingLocationGlyph } from "../MeetingLocationGlyph";

it("gives on-site and hybrid venues the same decorative meeting-room symbol", () => {
  const onsite = parseMeetingLocation("Sitzungszimmer 1");
  const hybrid = parseMeetingLocation(serializeMeetingLocation({
    format: "HYBRID", onsiteLabel: "Vereinshaus", onlineUrl: "https://example.invalid/meeting",
  }));
  const { container, rerender } = render(<MeetingLocationGlyph presence={onsite} />);
  expect(container.querySelector('[data-sce-sport-icon="meeting-room"]')).toHaveAttribute("aria-hidden", "true");
  rerender(<MeetingLocationGlyph presence={hybrid} />);
  expect(container.querySelector('[data-sce-sport-icon="meeting-room"]')).toBeInTheDocument();
});

it("uses a video symbol for online-only meetings and a neutral pin for an unspecified place", () => {
  const { container, rerender } = render(<MeetingLocationGlyph presence={parseMeetingLocation("https://example.invalid/meeting")} />);
  expect(container.querySelector("svg.lucide-video")).toBeInTheDocument();
  rerender(<MeetingLocationGlyph presence={parseMeetingLocation(null)} />);
  expect(container.querySelector("svg.lucide-map-pin")).toBeInTheDocument();
  expect(container.querySelector('[data-sce-sport-icon="meeting-room"]')).not.toBeInTheDocument();
});
