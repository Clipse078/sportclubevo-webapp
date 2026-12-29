// @vitest-environment jsdom
import { useState } from "react";
import { describe, expect, it, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/vereinsleitung/meetings/demo-meeting",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

import MeetingWorkspaceCollapsibleSection from "@/components/admin/meetings/workspace/MeetingWorkspaceCollapsibleSection";
import MeetingWorkspaceSectionNav from "@/components/admin/meetings/workspace/MeetingWorkspaceSectionNav";
import { MeetingParticipantsSection } from "@/components/admin/meetings/workspace/MeetingWorkspaceSections";
import {
  MeetingWorkspaceDirtyShell,
  MeetingWorkspaceDirtyStateSync,
} from "@/components/admin/meetings/workspace/MeetingWorkspaceDirtyShell";

const counts = {
  traktanden: 1,
  beschluesse: 0,
  pendenzenOpen: 0,
  teilnehmer: 2,
};

const previewParticipants = [
  {
    id: "p-1",
    name: "Alice Example",
    role: null,
    status: "INVITED" as const,
    userId: null,
    personId: "per-1",
  },
  {
    id: "p-2",
    name: "Bob Example",
    role: null,
    status: "INVITED" as const,
    userId: null,
    personId: "per-2",
  },
];

function DraftableTraktanden() {
  const [title, setTitle] = useState("Traktanden-Entwurf");
  return (
    <input
      data-testid="meeting-agenda-draft"
      value={title}
      aria-label="Traktandum"
      onChange={(event) => setTitle(event.target.value)}
    />
  );
}

type HarnessProps = {
  isDirty?: boolean;
  canManageParticipants?: boolean;
};

function SectionNavigationHarness({ isDirty = false, canManageParticipants = true }: HarnessProps) {
  return (
    <MeetingWorkspaceDirtyShell>
      <MeetingWorkspaceDirtyStateSync isDirty={isDirty} />
      <MeetingWorkspaceSectionNav counts={counts}>
        <MeetingWorkspaceCollapsibleSection
          sectionId="teilnehmer"
          title="Teilnehmer (2)"
        >
          <MeetingParticipantsSection
            meetingId="m-1"
            canManage={canManageParticipants}
            items={previewParticipants}
            onItemsChange={vi.fn()}
          />
        </MeetingWorkspaceCollapsibleSection>
        <MeetingWorkspaceCollapsibleSection sectionId="traktanden" title="Traktanden (1)">
          <DraftableTraktanden />
        </MeetingWorkspaceCollapsibleSection>
        <MeetingWorkspaceCollapsibleSection sectionId="beschluesse" title="Beschlüsse (0)">
          <div data-testid="beschluesse-content">Beschlüsse-Inhalt</div>
        </MeetingWorkspaceCollapsibleSection>
        <MeetingWorkspaceCollapsibleSection sectionId="pendenzen" title="Pendenzen (0)" lazy>
          <div data-testid="pendenzen-lazy-content">Pendenzen geladen</div>
        </MeetingWorkspaceCollapsibleSection>
        <MeetingWorkspaceCollapsibleSection sectionId="details" title="Sitzungsdetails">
          <div data-testid="details-content">Details</div>
        </MeetingWorkspaceCollapsibleSection>
      </MeetingWorkspaceSectionNav>
    </MeetingWorkspaceDirtyShell>
  );
}

describe("Meeting workspace section navigation (runtime)", () => {
  const originalHash = window.location.hash;

  // Test the actual lazy invitation component, not cold TS transform time.
  beforeAll(async () => { await import("@/components/admin/participation/SendEventInvitations"); });

  beforeEach(() => {
    window.history.replaceState(null, "", "/vereinsleitung/meetings/demo-meeting");
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    window.history.replaceState(null, "", `${window.location.pathname}${originalHash}`);
  });

  it("exposes exactly three primary workspace areas in canonical order", () => {
    render(<SectionNavigationHarness />);
    const tabs = within(screen.getByTestId("meeting-workspace-section-nav")).getAllByRole("link");
    const keys = tabs.map((link) =>
      link.getAttribute("data-testid")?.replace("meeting-workspace-tab-", ""),
    );
    expect(keys).toEqual(["traktanden", "teilnehmer", "beschluesse"]);
    expect(screen.getByRole("combobox", {name:"Sitzungsbereich"})).toHaveValue("traktanden");
  });

  it("defaults Traktanden expanded and Teilnehmer collapsed", () => {
    render(<SectionNavigationHarness />);
    expect(screen.getByTestId("meeting-workspace-section-traktanden")).toHaveAttribute(
      "data-expanded",
      "true",
    );
    expect(screen.getByTestId("meeting-workspace-section-teilnehmer")).toHaveAttribute(
      "data-expanded",
      "false",
    );
  });

  it("shows the participant count in navigation and hides inactive content", () => {
    render(<SectionNavigationHarness />);
    expect(screen.getByTestId("meeting-workspace-tab-teilnehmer")).toHaveTextContent("Teilnehmende (2)");
    expect(screen.getByTestId("meeting-workspace-section-teilnehmer")).not.toBeVisible();
  });

  it("opens the protocol area through navigation", () => {
    render(<SectionNavigationHarness />);
    const section = screen.getByTestId("meeting-workspace-section-beschluesse");
    expect(section).toHaveAttribute("data-expanded", "false");

    fireEvent.click(screen.getByTestId("meeting-workspace-tab-beschluesse"));
    expect(section).toHaveAttribute("data-expanded", "true");
    expect(screen.getByTestId("beschluesse-content")).toBeVisible();
  });

  it("updates aria-current to the clicked section", () => {
    render(<SectionNavigationHarness />);
    const nav = screen.getByTestId("meeting-workspace-section-nav");
    fireEvent.click(screen.getByTestId("meeting-workspace-tab-beschluesse"));
    expect(within(nav).getByTestId("meeting-workspace-tab-beschluesse")).toHaveAttribute(
      "aria-current",
      "location",
    );
    expect(within(nav).getByTestId("meeting-workspace-tab-traktanden")).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("shows only the selected area and groups protocol sub-sections", () => {
    render(<SectionNavigationHarness />);
    expect(screen.getByTestId("meeting-workspace-section-traktanden")).toHaveAttribute(
      "data-expanded",
      "true",
    );

    fireEvent.click(screen.getByTestId("meeting-workspace-tab-beschluesse"));
    expect(screen.getByTestId("meeting-workspace-section-traktanden")).not.toBeVisible();
    expect(screen.getByTestId("meeting-workspace-section-teilnehmer")).not.toBeVisible();
    expect(screen.getByTestId("meeting-workspace-section-beschluesse")).toBeVisible();
    expect(screen.getByTestId("meeting-workspace-section-pendenzen")).toBeVisible();
    expect(screen.getByTestId("meeting-workspace-section-details")).toBeVisible();
  });

  it("retains draft input between areas without discard prompt", () => {
    render(<SectionNavigationHarness isDirty />);
    const input = screen.getByTestId("meeting-agenda-draft");
    fireEvent.change(input, { target: { value: "Geändertes Traktandum" } });

    fireEvent.click(screen.getByTestId("meeting-workspace-tab-teilnehmer"));
    expect(screen.getByTestId("meeting-workspace-section-traktanden")).toHaveAttribute(
      "data-expanded",
      "false",
    );
    expect(screen.queryByRole("heading", { name: "Ungespeicherte Änderungen" })).not.toBeInTheDocument();
    expect(input).toHaveValue("Geändertes Traktandum");
    fireEvent.click(screen.getByTestId("meeting-workspace-tab-traktanden"));
    expect(input).toBeVisible();
    expect(input).toHaveValue("Geändertes Traktandum");
  });

  it("lazy-loads Pendenzen with the protocol area", () => {
    render(<SectionNavigationHarness />);
    expect(screen.queryByTestId("pendenzen-lazy-content")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", {name:"Sitzungsbereich"}), {target:{value:"beschluesse"}});
    expect(screen.getByTestId("pendenzen-lazy-content")).toBeInTheDocument();
  });

  it("opens section from hash deep link", () => {
    window.history.replaceState(
      null,
      "",
      "/vereinsleitung/meetings/demo-meeting#meeting-workspace-section-pendenzen",
    );
    render(<SectionNavigationHarness />);
    expect(screen.getByTestId("meeting-workspace-section-pendenzen")).toHaveAttribute(
      "data-expanded",
      "true",
    );
    expect(screen.getByTestId("meeting-workspace-section-traktanden")).toHaveAttribute(
      "data-expanded",
      "false",
    );
    expect(screen.getByTestId("pendenzen-lazy-content")).toBeInTheDocument();
  });

  it("reacts to Back/Forward hash changes", () => {
    render(<SectionNavigationHarness />);
    fireEvent.click(screen.getByTestId("meeting-workspace-tab-beschluesse"));
    expect(screen.getByTestId("meeting-workspace-section-beschluesse")).toHaveAttribute(
      "data-expanded",
      "true",
    );

    window.history.pushState(
      null,
      "",
      "/vereinsleitung/meetings/demo-meeting#meeting-workspace-section-traktanden",
    );
    fireEvent(window, new HashChangeEvent("hashchange"));

    const traktanden = screen.getByTestId("meeting-workspace-section-traktanden");
    expect(traktanden).toHaveAttribute("data-expanded", "true");
    const nav = screen.getByTestId("meeting-workspace-section-nav");
    expect(within(nav).getByTestId("meeting-workspace-tab-traktanden")).toHaveAttribute(
      "aria-current",
      "location",
    );
  });

  it("filters current replies and compares proposals without counting stale responses", () => {
    const start = "2099-01-01T12:00:00Z";
    const items = [
      { ...previewParticipants[0]!, invitationReply: "MAYBE" as const, invitationStartsAt: start, proposedStartAt: "2099-01-02T12:00:00Z" },
      { ...previewParticipants[1]!, status: "INVITED" as const, invitationReply: "YES" as const, invitationStartsAt: "2098-12-31T12:00:00Z" },
    ];
    render(<MeetingParticipantsSection meetingId="m-1" meetingDate={start} canManage allowInvitations items={items} onItemsChange={vi.fn()} />);
    expect(screen.getByText("1 von 2 beantwortet")).toBeInTheDocument();
    fireEvent.click(screen.getByText("1 Zeitvorschlag prüfen"));
    expect(screen.getByText(/Bisheriger Beginn/)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button",{name:/Offen 1/}));
    expect(screen.queryByText("Alice Example")).toBeNull();
    fireEvent.click(screen.getByText("Alle anzeigen"));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("labels each attendance control and limits sends to eligible meetings", async () => {
    const props = { meetingId: "m-1", canManage: true, items: previewParticipants, onItemsChange: vi.fn() };
    const view = render(<MeetingParticipantsSection {...props} />);
    expect(screen.getByRole("combobox", { name: "Anwesenheit von Alice Example" })).toHaveValue("INVITED");
    expect(screen.queryByText("Einladungen senden")).toBeNull();
    view.rerender(<MeetingParticipantsSection {...props} allowInvitations />);
    expect(await screen.findByText("Einladungen senden")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("meeting-participants-add-toggle"));
    expect(screen.queryByText("Einladungen senden")).toBeNull();
    expect(screen.getByLabelText("Rolle (optional)")).toBeInTheDocument();
  });

  it("uses German attendance labels for read-only users", () => {
    render(<MeetingParticipantsSection meetingId="m-1" canManage={false} allowInvitations
      items={[previewParticipants[0]!, { ...previewParticipants[1]!, status: "EXCUSED" }]} onItemsChange={vi.fn()} />);
    expect(within(screen.getByRole("list")).getByText("Eingeladen")).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getByText("Entschuldigt")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText("Einladungen senden")).toBeNull();
  });

  it("hides participant create controls when canManage is false", () => {
    render(<SectionNavigationHarness canManageParticipants={false} />);
    fireEvent.click(screen.getByTestId("meeting-workspace-tab-teilnehmer"));
    expect(screen.queryByTestId("meeting-participants-add-toggle")).not.toBeInTheDocument();
  });
});