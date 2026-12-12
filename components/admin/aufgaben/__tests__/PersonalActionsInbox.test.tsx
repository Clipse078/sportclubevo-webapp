/**
 * @vitest-environment jsdom
 */

import { vi } from "vitest";

vi.mock("@/app/(admin)/dashboard/aufgaben/personal-participation-actions", () => ({
  respondToPersonalParticipationAction: vi.fn(),
}));

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PersonalActionsInbox from "../PersonalActionsInbox";

describe("AUFGABEN-05-UI-A1 — PersonalActionsInbox", () => {
  it("S — shows range summary when total exceeds displayed rows", () => {
    const items = Array.from({ length: 50 }, (_, i) => ({
      id: `pa-${i}`,
      sourceType: "ATTENDANCE_RESPONSE" as const,
      sourceLabel: "Teilnahme",
      title: `Action ${i}`,
      subtitle: null,
      metaLine: null,
      href: null,
      emphasis: "calm" as const,
      inlineParticipationReady: false,
      inlineRequirementReady: false,
    }));

    render(
      <PersonalActionsInbox
        items={items}
        locale="de-CH"
        timeZone="Europe/Zurich"
        filter="all"
        showSourceFilters={false}
        totalActionableCount={65}
      />,
    );

    expect(screen.getByTestId("aufgaben-personal-action-type-legend")).toBeInTheDocument();

    expect(screen.getByTestId("personal-inbox-range-summary")).toHaveTextContent(
      "1–50 von 65",
    );
  });
});

it("keeps the task filter for a direct task open", () => {
  render(
    <PersonalActionsInbox
      items={[{
        id: "task:1", title: "Bericht", sourceType: "TASK", sourceLabel: "Aufgabe",
        href: "/dashboard/aufgaben/1", subtitle: null, metaLine: null, emphasis: "calm",
        inlineParticipationReady: false, inlineRequirementReady: false,
      }]}
      locale="de-CH" timeZone="Europe/Zurich" filter="tasks" showSourceFilters
    />,
  );
  const link = screen.getByRole("link", { name: /Bericht/ });
  expect(new URL(link.getAttribute("href")!, "https://example.org").searchParams.get("returnTo"))
    .toBe("/dashboard/aufgaben?bereich=meine&filter=tasks");
});

it("does not claim all work is done when a filter is empty", () => {
  render(<PersonalActionsInbox items={[]} locale="de-CH" timeZone="Europe/Zurich" filter="tasks" showSourceFilters />);
  expect(screen.queryByText("Alles erledigt")).toBeNull();
  expect(screen.getByRole("link", { name: "Aufgaben" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Alle anzeigen" }).getAttribute("href")).toBe(
    screen.getByRole("link", { name: "Alle" }).getAttribute("href"),
  );
});
