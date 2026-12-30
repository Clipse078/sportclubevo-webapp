// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RowAssignment } from "../RowAssignment";

const { request, refresh } = vi.hoisted(() => ({ request: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/shared/PeoplePicker", () => ({
  PeoplePicker: ({ onSelect }: { onSelect: (person: { id: string }) => void }) =>
    <button onClick={() => onSelect({ id: "new-owner" })}>Choose synthetic owner</button>,
}));
vi.mock("@/components/admin/aufgaben/TaskPeopleMultiPicker", () => ({ default: () => null }));
vi.mock("@/app/(admin)/dashboard/aufgaben/actions", () => ({ assignAufgabeAction: vi.fn() }));
vi.mock("../assignment-actions", () => ({ loadRowAssignees: vi.fn() }));

function view(id = "strategy-a") {
  return <RowAssignment assignment={{ kind: "ClubStrategy", id }} title="Synthetic strategy" owner="Old display">
    <span>Old display</span>
  </RowAssignment>;
}
function snapshot(id = "strategy-a", revision = 7) {
  return { ok: true, redirected: false, json: async () => ({ assignment: {
    id, responsiblePersonId: "current-owner", responsibleLabel: "Current synthetic owner", contentRevision: revision, lifecycle: "Aktiv",
  } }) };
}
beforeEach(() => {
  request.mockReset(); refresh.mockReset();
  vi.stubGlobal("fetch", request);
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function(this: HTMLDialogElement) { this.setAttribute("open", ""); } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function(this: HTMLDialogElement) { this.removeAttribute("open"); } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("strategy owner assignment", () => {
  it("uses the fresh server version and only refreshes for the matching acknowledged mutation", async () => {
    request.mockResolvedValueOnce(snapshot()).mockResolvedValueOnce({
      ok: true, redirected: false, json: async () => ({ id: "strategy-a", responsiblePersonId: "new-owner", contentRevision: 8 }),
    });
    render(view());
    fireEvent.click(screen.getByRole("button", { name: /Verantwortlich.*ändern/ }));
    await screen.findByText(/Current synthetic owner/);
    fireEvent.click(screen.getByRole("button", { name: "Choose synthetic owner" }));
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(request.mock.calls[0][0]).toContain("view=assignment&clubStrategyId=strategy-a");
    expect(request.mock.calls[1][1]).toMatchObject({
      method: "PATCH", body: JSON.stringify({ clubStrategyId: "strategy-a", field: "responsiblePersonId", before: 7, responsiblePersonId: "new-owner" }),
    });
  });
  it("stops a stale edit without refreshing, and permits cancelling", async () => {
    request.mockResolvedValueOnce(snapshot()).mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({}) });
    render(view());
    fireEvent.click(screen.getByRole("button", { name: /Verantwortlich.*ändern/ }));
    await screen.findByText(/Current synthetic owner/);
    fireEvent.click(screen.getByRole("button", { name: "Zuweisung entfernen" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("erneut öffnen");
    expect(screen.getByRole("button", { name: "Speichern" })).toBeDisabled();
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("rejects substituted read identity and closes abandoned scope", async () => {
    request.mockResolvedValueOnce(snapshot("foreign-strategy"));
    const rendered = render(view());
    fireEvent.click(screen.getByRole("button", { name: /Verantwortlich.*ändern/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("nicht verfügbar");
    expect(screen.getByRole("button", { name: "Speichern" })).toBeDisabled();
    rendered.rerender(view("strategy-b"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });
});
