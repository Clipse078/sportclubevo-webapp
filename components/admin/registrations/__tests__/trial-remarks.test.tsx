// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { TrialRemarks } from "../TrialRemarks";

const type = "PROBETRAINING";

it("shows the website submission once as literal multiline text", () => {
  const message = "Mittwoch möglich\n<b>bitte anrufen</b>";
  render(<TrialRemarks registration={{ type, message, payloadJson: { message, rawData: { remarks: message } } }} />);
  const section = screen.getByRole("region", { name: "Bemerkungen zur Anmeldung" });
  expect(section.querySelectorAll("p")).toHaveLength(1);
  expect(section.querySelector("p")?.textContent).toBe(message);
  expect(section.querySelector("b")).toBeNull();
});

it.each([
  { message: "Mittwoch" },
  { payloadJson: { message: "Mittwoch" } },
  { payloadJson: { rawData: { bemerkungen: "Mittwoch" } } },
  { payloadJson: { rawData: { notes: "Mittwoch" } } },
])("reads saved records without requiring a resubmission", registration => {
  const { container } = render(<TrialRemarks registration={{ type, ...registration }} />);
  expect(container.querySelector("p")?.textContent).toBe("Mittwoch");
});

it("keeps separate remarks, excluding appended football metadata and staff notes", () => {
  const { container } = render(<TrialRemarks registration={{ type, message: "Hallo\n\nAktueller Verein: Test",
    payloadJson: { message: "Hallo", rawData: { remarks: "Neu", internalNote: "Privat" } } }} />);
  expect(Array.from(container.querySelectorAll("p"), p => p.textContent)).toEqual(["Hallo", "Neu"]);
});

it("omits placeholders and other registration types", () => {
  const { container } = render(<>
    <TrialRemarks registration={{ type, message: "  ", payloadJson: { rawData: { remarks: "-" } } }} />
    <TrialRemarks registration={{ type: "OTHER", message: "Andere Anmeldung" }} />
  </>);
  expect(container.textContent).toBe("");
});
