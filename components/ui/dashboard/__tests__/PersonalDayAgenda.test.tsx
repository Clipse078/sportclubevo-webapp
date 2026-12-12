// @vitest-environment jsdom
import { resolvePersonalCalendarSelectedDayKey } from "@/lib/personal-agenda/resolve-personal-calendar-selected-day-key";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi } from "vitest";
import messages from "@/messages/de.json";
import { PersonalDayAgenda } from "../PersonalDayAgenda";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";

vi.mock("../PersonalProgrammePreviewRow", () => ({
  PersonalProgrammePreviewRow: ({ item }: { item: PersonalProgrammeItem }) => <span>{item.title}</span>,
}));

const days = Array.from({ length: 14 }, (_, i) => ({
  key: "2026-12-" + (12 + i), weekday: "Sa", label: "Tag " + i,
}));

it("filters by local day, preserves the full feed and respects the window boundaries", () => {
  render(
    <NextIntlClientProvider locale="de" messages={messages} timeZone="Europe/Zurich">
      <PersonalDayAgenda days={days} groups={[{
        dayKey: days[1].key, labelKind: "tomorrow",
        items: [{ id: "a", title: "Training" } as PersonalProgrammeItem],
      }]} timeLabelById={{}} />
    </NextIntlClientProvider>,
  );
  const button = (name: string) => screen.getByRole("button", { name });
  expect(button("Vorheriger Tag")).toBeDisabled();
  expect(screen.getByTestId("personal-programme-empty")).toBeVisible();
  fireEvent.click(button("Nächster Termin · Tag 1"));
  expect(button("Tag 1 · 1")).toHaveFocus();
  expect(button("Tag 1 · 1")).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button("Heute"));
  fireEvent.click(button("Nächster Tag"));
  expect(screen.getByText("Training")).toBeVisible();
  fireEvent.click(button("Tag 6 · 0"));
  expect(screen.queryByText("Training")).toBeNull();
  fireEvent.click(button("Tag 9 · 0"));
  fireEvent.click(button("Tag 12 · 0"));
  fireEvent.click(button("Tag 13 · 0"));
  expect(button("Nächster Tag")).toBeDisabled();
  fireEvent.click(button("Alle anzeigen"));
  expect(screen.getByText("Training")).toBeVisible();
  fireEvent.click(button("Heute"));
  expect(button("Tag 0 · 0")).toHaveAttribute("aria-pressed", "true");
});

it("opens the selected day across a year boundary and ignores dates outside the month", () => {
  const dates = days.map((day, i) => ({
    ...day, key: new Date(Date.UTC(2026, 11, 31 + i)).toISOString().slice(0, 10),
  }));
  render(
    <NextIntlClientProvider locale="de" messages={messages} timeZone="Europe/Zurich">
      <PersonalDayAgenda days={dates} groups={[]} timeLabelById={{}} calendarMonth="2026-12" />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Tag 2 · 0" }));
  const link = screen.getByTestId("personal-programme-open-calendar");
  expect(link).toHaveAttribute("href", "/dashboard/mein-programm?ansicht=kalender&monat=2027-01&tag=2027-01-02");
  const calendar = { monthParam: "2027-01", timeZone: "Europe/Zurich", todayKey: "2026-12-31", itemsByDayKey: {} };
  expect(resolvePersonalCalendarSelectedDayKey({ ...calendar, initialDayKey: "2027-01-02" })).toBe("2027-01-02");
  expect(resolvePersonalCalendarSelectedDayKey({ ...calendar, initialDayKey: "2026-12-31" })).toBe("2027-01-01");
  fireEvent.click(screen.getByRole("button", { name: "Alle anzeigen" }));
  expect(link).toHaveAttribute("href", "/dashboard/mein-programm?ansicht=kalender&monat=2026-12");
});
