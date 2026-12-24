// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { MeetingTraktandumAgendaNotes } from "@/components/admin/meetings/workspace/MeetingTraktandumAgendaNotes";
import { isTraktandumAgendaNotesDirty, readTraktandumAgendaNotesDraft, resetTraktandumAgendaNotesDraftStoreForTests } from "@/lib/meetings/meeting-traktandum-agenda-notes-draft";

const { update, MockMeetingWorkspaceApiError } = vi.hoisted(() => {
  class MockMeetingWorkspaceApiError extends Error {
    code?: string;
    payload: Record<string, unknown>;
    constructor(message: string, _status: number, payload: Record<string, unknown> = {}) {
      super(message);
      this.code = typeof payload.code === "string" ? payload.code : undefined;
      this.payload = payload;
    }
  }
  return { update: vi.fn(), MockMeetingWorkspaceApiError };
});

vi.mock("@/lib/meetings/meeting-workspace-mutations", () => ({
  meetingWorkspaceApi: {
    agenda: {
      update,
    },
  },
  MeetingWorkspaceApiError: MockMeetingWorkspaceApiError,
}));

describe("MeetingTraktandumAgendaNotes", () => {
  beforeEach(() => {
    resetTraktandumAgendaNotesDraftStoreForTests();
    update.mockReset();
  });

  it("shows protocol notes and Vorhaben background separately", () => {
    render(
      <MeetingTraktandumAgendaNotes
        meetingId="m1"
        agendaItemId="a1"
        agendaItem={{
          notes: "Protokolltext",
          initiative: { summary: "Kontext aus Vorhaben", description: null } as never,
        }}
        canManage
        testIdPrefix="t"
        onNotesSaved={() => {}}
      />,
    );
    expect(screen.getByTestId("t-topic-background")).toHaveTextContent("Kontext aus Vorhaben");
    expect(screen.getByTestId("t-notes-body")).toHaveTextContent("Protokolltext");
  });

  it("preserves draft on conflict and surfaces server text", async () => {
    update.mockRejectedValueOnce(
      new MockMeetingWorkspaceApiError("Konflikt", 409, {
        code: "NOTES_CONFLICT",
        currentNotes: "Server-Stand",
      }),
    );
    const onNotesSaved = vi.fn();
    render(
      <MeetingTraktandumAgendaNotes
        meetingId="m1"
        agendaItemId="a1"
        agendaItem={{ notes: "Alt", initiative: null }}
        canManage
        testIdPrefix="t"
        onNotesSaved={onNotesSaved}
      />,
    );
    fireEvent.click(screen.getByTestId("t-notes-edit-trigger"));
    fireEvent.change(screen.getByTestId("t-notes-draft"), { target: { value: "Neu lokal" } });
    fireEvent.click(screen.getByTestId("t-notes-save"));
    await waitFor(() => expect(onNotesSaved).toHaveBeenCalledWith("Server-Stand"));
    expect(screen.getByTestId("t-notes-draft")).toHaveValue("Neu lokal");
  });
  it("autosaves live notes without losing text entered during the first request", async () => {
    let release!: (response: unknown) => void;
    update.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    update.mockResolvedValueOnce({ item: { notes: "Second version" } });
    render(<MeetingTraktandumAgendaNotes meetingId="m1" agendaItemId="a1"
      agendaItem={{ notes: "Start", initiative: null }} canManage notesSectionTitle="Protokollnotizen"
      testIdPrefix="t" onNotesSaved={vi.fn()} />);
    fireEvent.click(screen.getByTestId("t-notes-edit-trigger"));
    fireEvent.change(screen.getByTestId("t-notes-draft"), { target: { value: "First version" } });
    await waitFor(() => expect(update).toHaveBeenCalledWith("m1", "a1", { notes: "First version", expectedNotes: "Start" }), {timeout: 2500});
    expect(isTraktandumAgendaNotesDirty(readTraktandumAgendaNotesDraft("m1","a1"))).toBe(true);
    fireEvent.change(screen.getByTestId("t-notes-draft"), { target: { value: "Second version" } });
    release({ item: { notes: "First version" } });
    await waitFor(() => expect(update).toHaveBeenCalledWith("m1", "a1", { notes: "Second version", expectedNotes: "First version" }), {timeout: 2500});
    await waitFor(() => expect(isTraktandumAgendaNotesDirty(readTraktandumAgendaNotesDraft("m1","a1"))).toBe(false));
    expect(screen.getByTestId("t-notes-draft")).toHaveValue("Second version");
  });

  it("halts automatic overwrite after a conflict even if the current server note is empty", async () => {
    update.mockRejectedValueOnce(new MockMeetingWorkspaceApiError("Konflikt", 409, {
      code: "NOTES_CONFLICT", currentNotes: null,
    }));
    update.mockResolvedValueOnce({ item: { notes: "My note" } });
    render(<MeetingTraktandumAgendaNotes meetingId="m1" agendaItemId="a1"
      agendaItem={{ notes: "Start", initiative: null }} canManage notesSectionTitle="Protokollnotizen"
      testIdPrefix="t" onNotesSaved={vi.fn()} />);
    fireEvent.click(screen.getByTestId("t-notes-edit-trigger"));
    fireEvent.change(screen.getByTestId("t-notes-draft"), { target: { value: "My note" } });
    fireEvent.click(screen.getByTestId("t-notes-save"));
    await screen.findByText("Aktuelle Server-Version");
    expect(screen.getByTestId("t-notes-draft")).toHaveValue("My note");
    expect(update).toHaveBeenCalledTimes(1);
    expect(isTraktandumAgendaNotesDirty(readTraktandumAgendaNotesDraft("m1","a1"))).toBe(true);
    fireEvent.click(screen.getByRole("button", {name:"Meine Version speichern"}));
    await waitFor(() => expect(update).toHaveBeenLastCalledWith("m1", "a1", { notes: "My note", expectedNotes: null }));
    await waitFor(() => expect(isTraktandumAgendaNotesDirty(readTraktandumAgendaNotesDraft("m1","a1"))).toBe(false));
  });

});