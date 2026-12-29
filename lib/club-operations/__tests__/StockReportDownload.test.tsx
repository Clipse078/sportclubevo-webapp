// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StockReportDownload } from "../StockReportDownload";
import type { StockReportResult } from "../stock-report";

let create: ReturnType<typeof vi.fn>;
let click: ReturnType<typeof vi.spyOn>;
let filename = "";
const report: StockReportResult = { ok: true, csv: "report", filename: "SCE-Materialbestand-2026-12-29.csv", count: 2 };
beforeEach(() => {
  filename = "";
  create = vi.fn(() => "blob:test");
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: vi.fn() }));
  click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { filename = this.download; });
});
afterEach(() => {
  cleanup();
  click.mockRestore();
  vi.unstubAllGlobals();
});

it("shows immediate pending feedback, prevents duplicate exports and downloads only confirmed data", async () => {
  let resolve!: (value: StockReportResult) => void;
  const exportAction = vi.fn(() => new Promise<StockReportResult>(done => { resolve = done; }));
  render(<StockReportDownload exportAction={exportAction}/>);
  const button = screen.getByRole("button");
  fireEvent.click(button);
  fireEvent.click(button);
  expect(exportAction).toHaveBeenCalledTimes(1);
  expect(button).toHaveProperty("disabled", true);
  expect(button.getAttribute("aria-busy")).toBe("true");
  await act(async () => { resolve(report); });
  expect(create).toHaveBeenCalledTimes(1);
  expect(filename).toBe(report.filename);
  expect(screen.getByRole("status").textContent).toContain("2 Artikeln");
  expect(button).toHaveProperty("disabled", false);
});
it("reports failed and over-limit exports, never downloads partial data, and allows retry", async () => {
  const exportAction = vi.fn().mockResolvedValueOnce({ ok: false, reason: "limit" }).mockRejectedValueOnce(Error("private")).mockResolvedValueOnce(report);
  render(<StockReportDownload exportAction={exportAction}/>);
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("keine Teilzahlen"));
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("erneut versuchen"));
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
});
it("does not deliver a late result after leaving the club workspace", async () => {
  let resolve!: (value: StockReportResult) => void;
  const exportAction = vi.fn(() => new Promise<StockReportResult>(done => { resolve = done; }));
  const view = render(<StockReportDownload exportAction={exportAction}/>);
  fireEvent.click(screen.getByRole("button"));
  view.unmount();
  await act(async () => { resolve(report); });
  expect(create).not.toHaveBeenCalled();
});
