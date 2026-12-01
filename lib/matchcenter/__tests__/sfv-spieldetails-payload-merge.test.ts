import { describe, expect, it } from "vitest";
import {
  buildSfvSpieldetailsPartialMockPayload,
  buildSfvSpieldetailsFullMockPayload,
} from "../__fixtures__/sfv-spieldetails-mock-payloads";
import { buildSfvSpieldetailsPayload } from "../sfv-spieldetails-presentation";
import { mergeSpieldetailsPayload } from "../sfv-spieldetails-payload-merge";

describe("sfv-spieldetails-payload-merge", () => {
  it("keeps roster slices when merging an events-only refresh", () => {
    const base = buildSfvSpieldetailsPartialMockPayload();
    const eventsOnly = buildSfvSpieldetailsPayload({
      players: null,
      bench: null,
      events: [],
      playersError: null,
      benchError: null,
      eventsError: null,
      skippedSections: { players: true, bench: true, events: false },
    });
    const merged = mergeSpieldetailsPayload(base, eventsOnly, ["events"]);
    expect(merged.rosterHome).toEqual(base.rosterHome);
    expect(merged.rosterAway).toEqual(base.rosterAway);
    expect(merged.sectionStatus.starters).toBe(base.sectionStatus.starters);
    expect(merged.timeline).toEqual([]);
    expect(merged.sectionStatus.timeline).toBe("empty");
  });

  it("applies a successful events refresh while preserving aufstellung tab data", () => {
    const base = buildSfvSpieldetailsPartialMockPayload();
    const refreshedEvents = buildSfvSpieldetailsFullMockPayload();
    const merged = mergeSpieldetailsPayload(base, refreshedEvents, ["events"]);
    expect(merged.timeline.length).toBeGreaterThan(0);
    expect(merged.rosterHome.length).toBe(base.rosterHome.length);
    expect(merged.sectionStatus.timeline).toBe("available");
  });
});