/**
 * @vitest-environment jsdom
 */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import deMessages from "@/messages/de.json";
import { PersonalDashboardWorkspace } from "../PersonalDashboardWorkspace";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";

vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: React.ComponentProps<"a"> & { prefetch?: boolean | null }) =>
    <a {...props} data-prefetch={String(prefetch !== false)} />,
}));

const baseItem: PersonalProgrammeItem = {
  id: "event-1",
  sourceType: "TRAINING",
  startsAt: new Date("2026-09-27T15:00:00.000Z"),
  title: "F2 Training",
  deepLink: "/dashboard/planner/edit/event-1",
  typeLabel: "Training",
  contextLabel: "F2 · Trainer",
  ariaLabel: "Training: F2 Training",
};

function renderWorkspace() {
  return render(
    <NextIntlClientProvider locale="de" messages={deMessages}>
      <PersonalDashboardWorkspace
        groups={[
          {
            dayKey: "2026-09-27",
            labelKind: "date",
            dateLabel: "Sonntag, 27. September",
            items: [baseItem],
          },
        ]}
        programmeSupported
        timeLabelById={{ "event-1": "17:00" }}
        monthParam="2026-09"
      />
    </NextIntlClientProvider>,
  );
}

describe("PersonalDashboardWorkspace", () => {
  it("links programme section to Mein Kalender and omits embedded calendar", () => {
    renderWorkspace();
    expect(screen.getByTestId("personal-programme-open-calendar")).toBeTruthy();
    expect(screen.getByTestId("personal-dashboard-programme-section")).toBeTruthy();
    expect(screen.queryByTestId("mock-select-day")).toBeNull();
    expect(screen.queryByTestId("personal-calendar-open")).toBeNull();
    expect(screen.queryByTestId("dashboard-cockpit-grid")).toBeNull();
  });

  it("keeps inbox, calendar and task links idle until the chosen section receives focus", () => {
    render(
      <NextIntlClientProvider locale="de" messages={deMessages}>
        <PersonalDashboardWorkspace
          groups={[]}
          programmeSupported
          timeLabelById={{}}
          attentionSlot={<span>Inbox</span>}
          attentionViewAllHref="/dashboard/notifications"
          tasksSlot={<span>Tasks</span>}
        />
      </NextIntlClientProvider>,
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(3);
    for (const link of links) expect(link).toHaveAttribute("data-prefetch", "false");
    const calendar = screen.getByTestId("personal-programme-open-calendar");
    fireEvent.focus(calendar);
    for (const link of links) expect(link).toHaveAttribute("data-prefetch", String(link === calendar));
  });

  it("top-aligns programme and tasks grid without stretch height utilities", () => {
    renderWorkspace();
    const pairing = screen.getByTestId("personal-dashboard-programme-tasks-grid");
    expect(pairing.className).toContain("items-start");
    expect(pairing.className).toContain("xl:grid-cols-2");
    expect(pairing.className).not.toContain("items-stretch");
    expect(pairing.className).not.toContain("h-full");
  });
});