/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import ActivityTabPanel from "../ActivityTabPanel";

afterEach(cleanup);

it("keeps the panel linked before first visit and retains edits after switching away", () => {
  const panel = (activeTab: "uebersicht" | "kommunikation") => (
    <ActivityTabPanel tabKey="kommunikation" activeTab={activeTab} deferUntilActive>
      <input aria-label="Kommentar" />
    </ActivityTabPanel>
  );
  const view = render(panel("uebersicht"));
  expect(screen.getByRole("tabpanel", { hidden: true }).hidden).toBe(true);
  expect(screen.queryByLabelText("Kommentar")).toBeNull();
  view.rerender(panel("kommunikation"));
  const input = screen.getByLabelText("Kommentar") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "Entwurf" } });
  view.rerender(panel("uebersicht"));
  view.rerender(panel("kommunikation"));
  expect(screen.getByLabelText("Kommentar")).toBe(input);
  expect(input.value).toBe("Entwurf");
});

it("mounts deep links immediately and leaves ordinary inactive tabs eager", () => {
  render(<>
    <ActivityTabPanel tabKey="aufgebot" activeTab="aufgebot" deferUntilActive>Squad</ActivityTabPanel>
    <ActivityTabPanel tabKey="spielbetrieb" activeTab="aufgebot">Editor</ActivityTabPanel>
  </>);
  expect(screen.getByRole("tabpanel").textContent).toBe("Squad");
  expect(screen.getByText("Editor")).toBeTruthy();
});
