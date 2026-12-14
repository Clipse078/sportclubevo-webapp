// @vitest-environment jsdom

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import VereinsleitungMeetingsList from "@/components/admin/vereinsleitung/VereinsleitungMeetingsList";
import type { MeetingRow } from "../VereinsleitungMeetingsList";

vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    children,
    href,
    prefetch,
    ...rest
  }: {
    children?: React.ReactNode;
    href: string;
    [key: string]: unknown;
  }) => (
    <a href={href} data-prefetch={String(prefetch)} {...rest}>
      {children}
    </a>
  ),
}));

function baseMeeting(overrides: Partial<MeetingRow> = {}): MeetingRow {
  return {
    slug: "vorstand-juni",
    title: "Vorstandssitzung Juni",
    meetingDate: new Date("2026-06-20T18:00:00.000Z"),
    location: "Clubhaus",
    attendeeCount: 8,
    plannedDurationMin: 90,
    status: "PLANNED",
    reviewStage: "DRAFT",
    visibilityScope: "ORGANISATION",
    ...overrides,
  };
}

describe("VereinsleitungMeetingsList", () => {
  it("exposes one primary card link per meeting with open label and title", () => {
    render(<VereinsleitungMeetingsList meetings={[baseMeeting()]} canManage />);

    const card = screen.getByTestId("vereinsleitung-meeting-card-vorstand-juni");
    const dateLine = within(card).getByTestId("vereinsleitung-meeting-date-vorstand-juni");
    expect(dateLine.textContent).toMatch(/2026/);
    expect(dateLine.textContent).toMatch(/20\.06/);
    const link = within(card).getByTestId("vereinsleitung-meeting-card-link");
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(link).toHaveAttribute("href", "/vereinsleitung/meetings/vorstand-juni");
    expect(within(card).getByTestId("vereinsleitung-meeting-card-title")).toHaveTextContent(
      "Vorstandssitzung Juni",
    );
    expect(within(card).getByTestId("vereinsleitung-meeting-card-open-label")).toHaveTextContent(
      "Öffnen",
    );
  });

  it("keeps Bearbeiten as an independent edit link when permitted", () => {
    render(<VereinsleitungMeetingsList meetings={[baseMeeting()]} canManage />);

    const card = screen.getByTestId("vereinsleitung-meeting-card-vorstand-juni");
    const edit = within(card).getByTestId("vereinsleitung-meeting-card-edit");
    expect(edit).toHaveAttribute("href", "/vereinsleitung/meetings/vorstand-juni/edit");
    expect(edit.className).toContain("pointer-events-auto");
  });

  it("hides Bearbeiten when manage permission is absent", () => {
    render(<VereinsleitungMeetingsList meetings={[baseMeeting()]} canManage={false} />);
    const card = screen.getByTestId("vereinsleitung-meeting-card-vorstand-juni");
    expect(within(card).queryByTestId("vereinsleitung-meeting-card-edit")).toBeNull();
  });
});

it("renders every meeting in order across hydration boundaries, including the final partial batch", () => {
  const meetings = Array.from({ length: 49 }, (_, i) => baseMeeting({ slug: "meeting-" + i }));
  render(<VereinsleitungMeetingsList meetings={meetings} canManage />);
  const links = screen.getAllByTestId("vereinsleitung-meeting-card-link");
  expect(links.map(link => link.getAttribute("href"))).toEqual(
    meetings.map(m => "/vereinsleitung/meetings/" + m.slug),
  );
  expect(screen.getAllByTestId("vereinsleitung-meeting-card-edit")).toHaveLength(49);
});
