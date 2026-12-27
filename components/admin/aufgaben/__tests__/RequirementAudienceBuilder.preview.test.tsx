// @vitest-environment jsdom
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RequirementAudienceBuilder from "../RequirementAudienceBuilder";
import { emptyRequirementAudienceSelection } from "@/lib/requirements/requirement-audience-selection";

const { preview } = vi.hoisted(() => ({ preview: vi.fn() }));
vi.mock("@/app/(admin)/dashboard/aufgaben/requirement-actions", () => ({
  previewRequirementDraftAudienceAction: preview,
}));
vi.mock("@/components/sce/recipient/SceRecipientSelector", () => ({ SceRecipientSelector: () => null }));
const first = { ...emptyRequirementAudienceSelection(), orgUnitIds: ["fictional-one"] };
const second = { ...emptyRequirementAudienceSelection(), orgUnitIds: ["fictional-two"] };
const success = (name?: string) => ({
  ok: true,
  preview: { resolvedTotal: 1, persons: name ? [{ personId: "fictional", displayName: name, secondary: null }] : [] },
});

describe("requirement recipient preview", () => {
  beforeEach(() => preview.mockReset());

  it("mounts the create flow without initialKnownPersons and performs only one preview per selection", async () => {
    preview.mockResolvedValue(success());
    render(<RequirementAudienceBuilder value={first} onChange={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("Empfänger werden berechnet");
    await screen.findByTestId("requirement-audience-preview");
    expect(preview).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("requirement-recipient-chip-ORG_UNIT:fictional-one")
      .querySelector('[data-sce-product-domain-icon="org-unit"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "fictional-one entfernen" })).toHaveClass("min-h-7", "min-w-7");
  });

  it("hides immediately on audience change and does not restore a superseded private list after denial", async () => {
    const user = userEvent.setup();
    let staleResolve: (value: unknown) => void = () => {};
    preview.mockResolvedValueOnce(success())
      .mockResolvedValueOnce(success("Fictional prior recipient"))
      .mockImplementationOnce(() => new Promise(resolve => { staleResolve = resolve; }))
      .mockResolvedValueOnce({ ok: false, message: "Kein Zugriff" });
    const view = render(<RequirementAudienceBuilder value={first} onChange={() => {}} />);
    await screen.findByTestId("requirement-audience-preview");
    await user.click(screen.getByTestId("requirement-audience-preview-toggle"));
    await screen.findByText("Fictional prior recipient");
    view.rerender(<RequirementAudienceBuilder value={second} onChange={() => {}} />);
    expect(screen.queryByText("Fictional prior recipient")).toBeNull();
    expect(screen.getByRole("status")).toBeInTheDocument();
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(3));
    view.rerender(<RequirementAudienceBuilder value={{ ...first }} onChange={() => {}} />);
    await screen.findByRole("alert");
    expect(screen.getByRole("alert")).toHaveTextContent("Kein Zugriff");
    await act(async () => { staleResolve(success("Fictional stale private recipient")); });
    expect(screen.queryByText("Fictional stale private recipient")).toBeNull();
    expect(screen.queryByTestId("requirement-audience-preview-list")).toBeNull();
  });

  it("does not restore an earlier private preview when immediately reopened", async () => {
    const user = userEvent.setup();
    preview.mockResolvedValueOnce(success())
      .mockResolvedValueOnce(success("Fictional private recipient"))
      .mockResolvedValueOnce({ ok: false, message: "Kein Zugriff" });
    render(<RequirementAudienceBuilder value={first} onChange={() => {}} />);
    await screen.findByTestId("requirement-audience-preview");
    await user.click(screen.getByTestId("requirement-audience-preview-toggle"));
    await screen.findByText("Fictional private recipient");
    // The close/read may still be debouncing when we reopen. The previous
    // expanded list must not be reused, even though the audience is unchanged.
    await user.click(screen.getByTestId("requirement-audience-preview-toggle"));
    expect(screen.queryByText("Fictional private recipient")).toBeNull();
    await user.click(screen.getByTestId("requirement-audience-preview-toggle"));
    expect(screen.queryByText("Fictional private recipient")).toBeNull();
    await screen.findByRole("alert");
  });

  it("offers a safe fresh read after transport failure without reporting zero recipients", async () => {
    const user = userEvent.setup();
    preview.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(success());
    render(<RequirementAudienceBuilder value={first} onChange={() => {}} />);
    await screen.findByRole("alert");
    expect(screen.queryByTestId("requirement-audience-zero-warning")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Erneut prüfen" }));
    expect(screen.getByRole("status")).toBeInTheDocument();
    await screen.findByTestId("requirement-audience-preview");
    expect(preview).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
