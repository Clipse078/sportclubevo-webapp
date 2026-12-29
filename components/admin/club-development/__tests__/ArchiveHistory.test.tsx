// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ArchiveHistory from "../ArchiveHistory";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), reopen: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("../reopen", () => ({ reopen: mocks.reopen }));

const entries = [{
  id: "event", action: "CLOSED", by: "Local manager", at: "2026-12-29T05:00:00Z", note: "Prüfung",
}];

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("read-only archive history", () => {
  it.each(["Target", "Task"] as const)("withholds %s actions when the parent is locked", kind => {
    render(<ArchiveHistory kind={kind} id="child" locked allowed ancestorLocked entries={entries}/>);
    expect(screen.getByText(/Schreibgeschützt · Zuerst/)).toBeInTheDocument();
    expect(screen.queryByText("Wieder öffnen")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByText("Verlauf · 1"));
    expect(screen.getByText("Prüfung")).toBeVisible();
    expect(mocks.reopen).not.toHaveBeenCalled();
  });

  it("does not mislabel a cancelled child as completed", () => {
    render(<ArchiveHistory kind="Task" id="child" locked={false} ancestorLocked allowed={false} entries={[]}/>);
    expect(screen.getByText(/Schreibgeschützt/)).toBeVisible();
    expect(screen.queryByText(/Abgeschlossen/)).toBeNull();
  });

  it("keeps an independent closed goal read-only for readers", () => {
    render(<ArchiveHistory kind="Target" id="goal" locked allowed={false} entries={entries}/>);
    expect(screen.getByText("Abgeschlossen · Schreibgeschützt")).toBeVisible();
    expect(screen.queryByText("Wieder öffnen")).toBeNull();
  });

  it("requires a reason after the ancestor is reopened", async () => {
    const view = render(<ArchiveHistory kind="Task" id="child" locked ancestorLocked allowed entries={entries}/>);
    view.rerender(<ArchiveHistory kind="Task" id="child" locked allowed entries={entries}/>);
    fireEvent.click(screen.getByText("Wieder öffnen", { selector: "summary" }));
    const field = screen.getByLabelText("Begründung für den Verlauf");
    expect(field).toBeRequired();
    fireEvent.change(field, { target: { value: "    " } });
    expect(screen.getByRole("button", { name: "Wieder öffnen" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Wieder öffnen" }));
    expect(mocks.reopen).not.toHaveBeenCalled();
    mocks.reopen.mockResolvedValueOnce(true);
    fireEvent.change(field, { target: { value: "  Korrektur  " } });
    fireEvent.click(screen.getByRole("button", { name: "Wieder öffnen" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(mocks.reopen).toHaveBeenCalledWith({ kind: "Task", id: "child", reason: "Korrektur" });
  });
});
