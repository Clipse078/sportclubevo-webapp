// @vitest-environment jsdom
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
