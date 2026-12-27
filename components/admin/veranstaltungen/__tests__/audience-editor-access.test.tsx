/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClubEventParticipationAudienceEditorCore } from "../ClubEventParticipationAudienceEditorCore";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/lib/collaboration/client/use-collaboration-mutation", () => ({
  useCollaborationMutation: () => ({
    attachCycleBaseline: (payload: unknown) => ({ payload, cycleRequested: false }),
    applyMutationCollaboration: vi.fn(),
  }),
}));
const listEntry = { id: "entry", kind: "TEAM", label: "Fiktives Team", referenceId: "fictional" };
const api = vi.fn();
const response = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const renderEditor = (eventId = "event-a", disabled = false) => <ClubEventParticipationAudienceEditorCore eventId={eventId} disabled={disabled} />;
beforeEach(() => { api.mockReset(); vi.stubGlobal("fetch", api); });
afterEach(() => vi.unstubAllGlobals());

describe("private event audience editor authority", () => {
  it("shows server read-only and masked unavailable records without loading team choices", async () => {
    api.mockResolvedValue(response({ entries: [listEntry, { id: "masked", kind: "PERSON", label: "—", referenceId: "" }], canManage: false }));
    render(renderEditor());
    expect(await screen.findByText("Nur lesen")).toBeInTheDocument();
    expect(screen.getByText("Nicht mehr verfügbar")).toBeInTheDocument();
    expect(screen.queryByTestId("club-event-audience-entry-remove")).toBeNull();
    expect(screen.queryByTestId("club-event-audience-team-select")).toBeNull();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("fails closed when an older response contains no explicit management capability", async () => {
    api.mockResolvedValue(response({ entries: [listEntry] }));
    render(renderEditor());
    expect(await screen.findByText("Nur lesen")).toBeInTheDocument();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("clears old labels on event switch and ignores a late previous-event response", async () => {
    let late!: (value: unknown) => void;
    api.mockImplementation((url: string) => url.includes("event-a")
      ? new Promise(resolve => { late = resolve; })
      : Promise.resolve(response({ error: "Kein Zugriff." }, 403)));
    const { rerender } = render(renderEditor());
    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    rerender(renderEditor("event-b"));
    expect(await screen.findByText("Kein Zugriff auf die Zielgruppe.")).toBeInTheDocument();
    await act(async () => late(response({ entries: [listEntry], canManage: true })));
    expect(screen.queryByText("Fiktives Team", { exact: false })).toBeNull();
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("clears an already visible audience when refresh rejects and safely retries", async () => {
    api.mockResolvedValueOnce(response({ entries: [listEntry], canManage: false }))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(response({ entries: [], canManage: false }));
    render(renderEditor());
    expect(await screen.findByText("Fiktives Team", { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Neu laden" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Zielgruppe konnte nicht geladen werden.");
    expect(screen.queryByText("Fiktives Team", { exact: false })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Neu laden" }));
    expect(await screen.findByText("Keine Zielgruppe festgelegt.")).toBeInTheDocument();
  });

  it("clears an already visible audience when its live read permission is revoked", async () => {
    api.mockResolvedValueOnce(response({ entries: [listEntry], canManage: false }))
      .mockResolvedValueOnce(response({ error: "Kein Zugriff." }, 403));
    render(renderEditor());
    expect(await screen.findByText("Fiktives Team", { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Neu laden" }));
    expect(await screen.findByText("Kein Zugriff auf die Zielgruppe.")).toBeInTheDocument();
    expect(screen.queryByTestId("club-event-audience-list")).toBeNull();
  });

  it("clears label and actions immediately when a write is denied", async () => {
    api.mockImplementation((url: string, init?: RequestInit) => Promise.resolve(
      init?.method === "DELETE" ? response({ error: "Kein Zugriff." }, 403)
        : url === "/api/teams" ? response([{id:"fictional",name:"Fiktives Team",isActive:true}])
          : response({ entries: [listEntry], canManage: true })));
    render(renderEditor());
    fireEvent.click(await screen.findByTestId("club-event-audience-entry-remove"));
    expect(await screen.findByText("Kein Zugriff auf die Zielgruppe.")).toBeInTheDocument();
    expect(screen.queryByTestId("club-event-audience-list")).toBeNull();
    expect(screen.queryByTestId("club-event-audience-team-select")).toBeNull();
  });

  it("does not loop or reveal team choices on independent team-list denial", async () => {
    api.mockImplementation((url: string) => Promise.resolve(url === "/api/teams"
      ? response({error:"Kein Zugriff."},403) : response({entries:[listEntry],canManage:true})));
    render(renderEditor());
    expect(await screen.findByRole("alert")).toHaveTextContent("Teams konnten nicht geladen werden.");
    expect(screen.getByTestId("club-event-audience-team-select")).toBeDisabled();
    expect(api).toHaveBeenCalledTimes(2);
  });
});
