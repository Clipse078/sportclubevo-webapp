/**
 * @vitest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/app/(admin)/dashboard/aufgaben/actions", () => ({
  createQuickAufgabeAction: vi.fn(),
  searchQuickCreateAssigneesAction: vi.fn().mockResolvedValue({ ok: true, options: [] }),
}));

import MeineAufgabenQuickCreateDialog from "../MeineAufgabenQuickCreateDialog";

describe("MeineAufgabenQuickCreateDialog", () => {
  it("opens inline collapsible card with default assignee", async () => {
    render(
      <MeineAufgabenQuickCreateDialog
        canCreateSelf
        canAssignOthers={false}
        timeZone="Europe/Zurich"
        currentUser={{
          userId: "u-self",
          firstName: "Sam",
          lastName: "Tester",
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("meine-aufgaben-create-open"));
    expect(await screen.findByTestId("meine-aufgaben-create-inline-card")).toBeInTheDocument();
    expect(screen.getByTestId("meine-aufgaben-create-assignees")).toHaveTextContent("Sam Tester");
  });
});


it("defers mounting the collapsed editor, focuses the form on open, preserves drafts on collapse and clears on cancel", async () => {
  function InlineComposer() {
    const [expanded, setExpanded] = useState(false);
    return <MeineAufgabenQuickCreateDialog canCreateSelf canAssignOthers={false}
      timeZone="Europe/Zurich" currentUser={{ userId: "u-self", firstName: "Sam", lastName: "Tester" }}
      hideTrigger inlineFlow expanded={expanded} onExpandedChange={setExpanded} />;
  }
  render(<InlineComposer />);
  const disclosure = screen.getByTestId("meine-aufgaben-create-collapse");
  expect(disclosure).toHaveAttribute("aria-expanded", "false");
  expect(document.getElementById(disclosure.getAttribute("aria-controls")!)).not.toBeVisible();
  expect(screen.queryByTestId("meine-aufgaben-create-title")).toBeNull();
  expect(screen.queryByTestId("meine-aufgaben-create-submit")).toBeNull();
  expect(screen.queryByTestId("task-description-serialized")).toBeNull();
  fireEvent.click(disclosure);
  const title = await screen.findByTestId("meine-aufgaben-create-title");
  expect(title).toBeVisible();
  await waitFor(() => expect(title).toHaveFocus());
  expect(screen.getByTestId("task-description-serialized")).toHaveValue("");
  expect(await screen.findByTestId("task-description-editor")).toBeVisible();
  fireEvent.change(title, { target: { value: "Preserved draft" } });
  fireEvent.click(disclosure);
  expect(title).not.toBeVisible();
  fireEvent.click(disclosure);
  expect(screen.getByTestId("meine-aufgaben-create-title")).toHaveValue("Preserved draft");
  fireEvent.click(screen.getByTestId("meine-aufgaben-create-cancel"));
  expect(disclosure).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(disclosure);
  expect(screen.getByTestId("meine-aufgaben-create-title")).toHaveValue("");
});
