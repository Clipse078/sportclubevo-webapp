// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { WaitingListEntryItem } from "@/lib/registrations/waiting-list-queries";
import { WaitingListWorkspace } from "../WaitingListWorkspace";

vi.mock("../WaitingListDetailDrawer", () => ({
  WaitingListDetailDrawer: ({ entry, onClose }: { entry: WaitingListEntryItem; onClose: () => void }) => (
    <div>Detail {entry.id}<button onClick={onClose}>Schliessen</button></div>
  ),
}));

it("keeps active search global and shows withdrawn and rejected entries under the combined metric", () => {
  const rows = Array.from({ length: 1002 }, (_, i) => ({
    id: String(i), status: i === 0 ? "WITHDRAWN" : i === 1 ? "REJECTED" : "WAITING",
    addedAt: "2026-10-04T12:00:00Z", priority: "NORMAL", scopeType: "TARGET_GROUP",
    registration: { id: String(i), firstName: "Test", lastName: "Person-" + i, email: "qa@example.invalid",
      type: "PROBETRAINING", submittedAt: "2026-10-02T12:00:00Z" },
  } as WaitingListEntryItem));
  const ui = render(<WaitingListWorkspace tenantSlug="test" initialEntries={rows} canEdit={false}
    canDelete={false} eligibleCoordinators={[]} currentUserId={null} />);
  expect(ui.getByText("30 von 1000 angezeigt")).toBeTruthy();
  const ended = ui.getByRole("button", { name: /Abgesagt .* beendet/ });
  fireEvent.click(ended);
  expect(ui.container.querySelectorAll("tbody tr")).toHaveLength(2);
  expect(ui.getByText("Test Person-0")).toBeTruthy();
  expect(ui.getByText("Test Person-1")).toBeTruthy();
  fireEvent.click(ended);
  const status = ui.getByRole("combobox", { name: "Status" });
  fireEvent.change(status, { target: { value: "REJECTED" } });
  expect(ui.getByText("Test Person-1")).toBeTruthy();
  expect(ui.queryByText("Test Person-0")).toBeNull();
  fireEvent.change(status, { target: { value: "" } });
  expect(ui.getByText("30 von 1000 angezeigt")).toBeTruthy();
  fireEvent.change(ui.getByLabelText("Suchen"), { target: { value: "  person-1001 " } });
  const opener = ui.getByRole("button", { name: "Details öffnen für Test Person-1001" });
  fireEvent.click(opener);
  expect(document.activeElement).toBe(ui.getByRole("complementary", { name: "Wartelistendetails" }));
  expect(ui.getByText("Detail 1001")).toBeTruthy();
  fireEvent.click(ui.getByText("Schliessen"));
  expect(document.activeElement).toBe(opener);
});
