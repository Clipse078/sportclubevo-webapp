// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MeetingCarryForwardPanel } from "../MeetingCarryForwardPanel";

const { request, applied } = vi.hoisted(() => ({ request: vi.fn(), applied: vi.fn() }));
function item(key: string, title: string) {
  return { key, title, sourceType: "AGENDA_OPEN", sourceMeetingId: "prior", sourceMeetingTitle: "Earlier synthetic meeting", sourceMeetingDate: "2026-12-20T00:00:00Z", statusLabel: "Offen", ownerLabel: null, sourceAgendaItemId: key };
}
function ok(data: unknown) { return { ok: true, redirected: false, json: async () => data }; }
function view(meetingId = "meeting-a", canManage = true) {
  return <MeetingCarryForwardPanel meetingId={meetingId} canManage={canManage} onApplied={applied} />;
}
beforeEach(() => { request.mockReset(); applied.mockReset(); vi.stubGlobal("fetch", request); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows the actual result after applying a selection and reloads confirmed source data", async () => {
  request.mockResolvedValueOnce(ok({ items: [item("old-agenda", "Synthetic open topic")] }))
    .mockResolvedValueOnce(ok({ agendaCreated: 1, tasksLinked: 0, skipped: 0 }))
    .mockResolvedValueOnce(ok({ items: [] }));
  render(view());
  fireEvent.click(screen.getByRole("button", { name: /Offene Themen übernehmen/ }));
  fireEvent.click(await screen.findByRole("switch", { name: "Synthetic open topic zur Übernahme auswählen" }));
  fireEvent.click(screen.getByRole("button", { name: "1 übernehmen" }));
  await screen.findByText("1 Traktanden übernommen · 0 Aufgaben verknüpft · 0 übersprungen");
  expect(applied).toHaveBeenCalledOnce();
  expect(request.mock.calls[1][1]).toMatchObject({ method: "POST", redirect: "error" });
});

it("does not confirm an invalid response and aborts the abandoned meeting's read", async () => {
  let resolveOld!: (value: unknown) => void;
  request.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
    .mockResolvedValueOnce(ok({ items: [item("new-agenda", "Synthetic new topic")] }))
    .mockResolvedValueOnce(ok({ unexpected: true }));
  const tree = render(view());
  const abandonedSignal = request.mock.calls[0][1].signal as AbortSignal;
  tree.rerender(view("meeting-b"));
  expect(abandonedSignal.aborted).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /Offene Themen übernehmen/ }));
  fireEvent.click(await screen.findByRole("switch", { name: "Synthetic new topic zur Übernahme auswählen" }));
  await act(async () => { resolveOld(ok({ items: [item("old-agenda", "Abandoned private topic")] })); });
  expect(screen.queryByText("Abandoned private topic")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "1 übernehmen" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Übernahme nicht bestätigt");
  expect(applied).not.toHaveBeenCalled();
  tree.rerender(view("meeting-b", false));
  await waitFor(() => expect(screen.queryByText(/Offene Themen übernehmen/)).toBeNull());
});
