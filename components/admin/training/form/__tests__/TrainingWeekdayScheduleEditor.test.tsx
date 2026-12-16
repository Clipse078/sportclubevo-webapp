/**
 * @vitest-environment jsdom
 *
 * TRAININGS-UX-02B — weekday schedule time control integrity.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TrainingWeekdayScheduleEditor from "@/components/admin/training/form/TrainingWeekdayScheduleEditor";
import {
  TRAINING_FORM_COMPACT_TIME_INPUT_CLASS,
  TRAINING_WEEKDAY_SCHEDULE_GRID_CLASS,
  TRAINING_WEEKDAY_SCHEDULE_TIME_GRID_TRACK,
} from "@/components/admin/training/form/training-form-layout";
import type { Weekday } from "@/lib/training/types";

const ROWS = [
  {
    weekday: "WEDNESDAY" as Weekday,
    label: "Mittwoch",
    enabled: true,
    startsAt: "19:45",
    endsAt: "21:15",
  },
];

describe("TrainingWeekdayScheduleEditor — HH:MM display integrity", () => {
  it("preserves full HH:MM values in controlled inputs (19:45, 21:15)", () => {
    render(
      <TrainingWeekdayScheduleEditor
        rows={ROWS}
        onToggle={vi.fn()}
        onTimeChange={vi.fn()}
        testIdPrefix="training-series-weekday"
      />,
    );

    expect(screen.getByTestId("training-series-weekday-wednesday-start-input")).toHaveValue("19:45");
    expect(screen.getByTestId("training-series-weekday-wednesday-end-input")).toHaveValue("21:15");
    expect(screen.getByText("1 h 30 min")).toBeInTheDocument();
  });

  it("emits complete values on change without truncating minutes", () => {
    const onTimeChange = vi.fn();
    render(
      <TrainingWeekdayScheduleEditor rows={ROWS} onToggle={vi.fn()} onTimeChange={onTimeChange} />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: /^Mittwoch Beginn/ }), { target: { value: "08:00" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: /^Mittwoch Beginn/ }), { key: "Tab" });
    fireEvent.blur(screen.getByRole("textbox", { name: /^Mittwoch Beginn/ }));
    expect(onTimeChange).toHaveBeenCalledWith("WEDNESDAY", "startsAt", "08:00");

    fireEvent.change(screen.getByRole("textbox", { name: /^Mittwoch Ende/ }), { target: { value: "23:59" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: /^Mittwoch Ende/ }), { key: "Tab" });
    fireEvent.blur(screen.getByRole("textbox", { name: /^Mittwoch Ende/ }));
    expect(onTimeChange).toHaveBeenCalledTimes(2);
    expect(onTimeChange).toHaveBeenCalledWith("WEDNESDAY", "endsAt", "23:59");
  });

  it("blocks invalid times and recovers when corrected", () => {
    const change = vi.fn();
    render(<TrainingWeekdayScheduleEditor rows={ROWS} onToggle={vi.fn()} onTimeChange={change} />);
    const end = screen.getByRole("textbox", { name: /^Mittwoch Ende/ });
    fireEvent.change(end, { target: { value: "25:00" } });
    expect(fireEvent.keyDown(end, { key: "Enter" })).toBe(false);
    expect(end).toBeInvalid();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
    fireEvent.change(end, { target: { value: "2205" } });
    fireEvent.blur(end);
    expect(end).toBeValid();
    expect(end).toHaveValue("22:05");
    expect(change).toHaveBeenCalledWith("WEDNESDAY", "endsAt", "22:05");
  });

  it("supports additional canonical wall-clock samples", () => {
    render(
      <TrainingWeekdayScheduleEditor
        rows={[
          {
            weekday: "MONDAY",
            label: "Montag",
            enabled: true,
            startsAt: "17:00",
            endsAt: "18:30",
          },
        ]}
        onToggle={vi.fn()}
        onTimeChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("textbox", { name: /^Montag Beginn/ })).toHaveValue("17:00");
    expect(screen.getByRole("textbox", { name: /^Montag Ende/ })).toHaveValue("18:30");
    expect(screen.getByText("1 h 30 min")).toBeInTheDocument();
  });

  it("uses layout contract wide enough for 24-hour time inputs (7rem Von/Bis tracks)", () => {
    render(
      <TrainingWeekdayScheduleEditor rows={ROWS} onToggle={vi.fn()} onTimeChange={vi.fn()} />,
    );

    expect(TRAINING_WEEKDAY_SCHEDULE_TIME_GRID_TRACK).toBe("7rem");
    expect(TRAINING_WEEKDAY_SCHEDULE_GRID_CLASS).toContain("7rem_7rem");

    const row = screen.getByTestId("training-weekday-wednesday");
    expect(row.className).toMatch(/sm:grid-cols-\[minmax\(0,1\.2fr\)_7rem_7rem/);

    const startInput = screen.getByRole("textbox", { name: /^Mittwoch Beginn/ });
    for (const token of TRAINING_FORM_COMPACT_TIME_INPUT_CLASS.split(" ")) {
      expect(startInput.className).toContain(token);
    }
  });
});
