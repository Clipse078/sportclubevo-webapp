/**
 * @vitest-environment jsdom
 */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PlanningHubVisibleTimeRangeControl from "../PlanningHubVisibleTimeRangeControl";
import { WeekplannerVisibleTimeRangeProvider } from "../WeekplannerVisibleTimeRangeContext";
import { persistWeekplannerVisibleTimeRange, WEEKPLANNER_VISIBLE_TIME_RANGE_STORAGE_KEY, readStoredWeekplannerVisibleTimeRange } from "@/lib/planning-hub/weekplanner-visible-time-range";

describe("PlanningHubVisibleTimeRangeControl", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("saves custom range to canonical localStorage preference", () => {
    render(
      <WeekplannerVisibleTimeRangeProvider>
        <PlanningHubVisibleTimeRangeControl />
      </WeekplannerVisibleTimeRangeProvider>,
    );

    fireEvent.change(screen.getByTestId("planning-hub-visible-time-start"), {
      target: { value: String(7 * 60) },
    });
    fireEvent.change(screen.getByTestId("planning-hub-visible-time-end"), {
      target: { value: String(21 * 60 + 30) },
    });
    fireEvent.click(screen.getByTestId("planning-hub-visible-time-save"));

    expect(readStoredWeekplannerVisibleTimeRange()).toEqual({
      startMinutes: 7 * 60,
      endMinutes: 21 * 60 + 30,
    });
  });

  it("loads the stored range and follows external storage changes until the user edits", () => {
    persistWeekplannerVisibleTimeRange({ startMinutes: 420, endMinutes: 1200 });
    render(<WeekplannerVisibleTimeRangeProvider><PlanningHubVisibleTimeRangeControl /></WeekplannerVisibleTimeRangeProvider>);
    const start = screen.getByTestId("planning-hub-visible-time-start");
    expect(start).toHaveValue("420");
    act(() => {
      persistWeekplannerVisibleTimeRange({ startMinutes: 480, endMinutes: 1200 });
      window.dispatchEvent(new StorageEvent("storage", { key: WEEKPLANNER_VISIBLE_TIME_RANGE_STORAGE_KEY }));
    });
    expect(start).toHaveValue("480");
    fireEvent.change(start, { target: { value: "540" } });
    act(() => {
      persistWeekplannerVisibleTimeRange({ startMinutes: 600, endMinutes: 1200 });
      window.dispatchEvent(new StorageEvent("storage", { key: WEEKPLANNER_VISIBLE_TIME_RANGE_STORAGE_KEY }));
    });
    expect(start).toHaveValue("540");
  });

  it("reports failed storage rather than falsely confirming the new range", () => {
    render(<WeekplannerVisibleTimeRangeProvider><PlanningHubVisibleTimeRangeControl /></WeekplannerVisibleTimeRangeProvider>);
    fireEvent.change(screen.getByTestId("planning-hub-visible-time-start"), { target: { value: "420" } });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error("Storage blocked"); });
    try {
      fireEvent.click(screen.getByTestId("planning-hub-visible-time-save"));
      expect(screen.getByTestId("planning-hub-visible-time-error")).toHaveTextContent("Zeitraum konnte nicht gespeichert werden.");
      expect(readStoredWeekplannerVisibleTimeRange().startMinutes).toBe(480);
      expect(screen.getByTestId("planning-hub-visible-time-start")).toHaveValue("420");
    } finally {
      setItem.mockRestore();
    }
  });

  it("blocks saving when end is before start", () => {
    render(
      <WeekplannerVisibleTimeRangeProvider>
        <PlanningHubVisibleTimeRangeControl />
      </WeekplannerVisibleTimeRangeProvider>,
    );

    fireEvent.change(screen.getByTestId("planning-hub-visible-time-start"), {
      target: { value: String(20 * 60) },
    });
    fireEvent.change(screen.getByTestId("planning-hub-visible-time-end"), {
      target: { value: String(10 * 60) },
    });
    fireEvent.click(screen.getByTestId("planning-hub-visible-time-save"));

    expect(screen.getByTestId("planning-hub-visible-time-error")).toBeInTheDocument();
    expect(readStoredWeekplannerVisibleTimeRange().startMinutes).toBe(8 * 60);
  });
});
