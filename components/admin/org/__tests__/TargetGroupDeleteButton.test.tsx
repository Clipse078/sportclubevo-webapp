// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import TargetGroupDeleteButton from "../TargetGroupDeleteButton";
const mocks = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));
const version = "2026-12-27T03:00:00.000Z";
const show = () => render(<TargetGroupDeleteButton targetGroupId="fictional-group" targetGroupKey="fictional" targetGroupName="Fiktiv" />);
const dialog = () => within(screen.getByRole("dialog"));

describe("versioned permanent removal confirmation (mocked HTTP only)", () => {
  beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("fetch", mocks.fetch); });
  afterEach(() => vi.unstubAllGlobals());

  it("never confirms when preview lacks a usable revision", async () => {
    mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ impact: {} }) });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Endgültig löschen" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Vorschau nicht verfügbar.");
    expect(dialog().getByRole("button", { name: "Endgültig löschen" })).toBeDisabled();
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("sends the exact preview version and requires explicit confirmation", async () => {
    mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ impact: { version } }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Zielgruppe wurde geändert." }) });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Endgültig löschen" }));
    const confirm = dialog().getByRole("button", { name: "Endgültig löschen" });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(confirm);
    expect(await screen.findByRole("alert")).toHaveTextContent("Zielgruppe wurde geändert.");
    expect(mocks.fetch).toHaveBeenLastCalledWith(
      "/api/target-groups/fictional-group/permanent?confirm=true&version=" + encodeURIComponent(version),
      { method: "DELETE" },
    );
    expect(confirm).toBeDisabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
