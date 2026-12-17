/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import TargetForm from "../TargetForm";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/components/admin/aufgaben/TaskDescriptionFormField", () => ({
  default: ({ initialStored }: { initialStored: string | null }) =>
    <textarea aria-label="Beschreibung" defaultValue={initialStored ?? ""} />,
}));

it("opens the optional editor on request without resetting the title", async () => {
  render(<TargetForm mode="create" layout="composer" />);
  const title = screen.getByLabelText(/Titel/);
  fireEvent.change(title, { target: { value: "Junioren" } });
  const add = screen.getByRole("button", { name: /Beschreibung hinzuf/ });
  expect(screen.queryByLabelText("Beschreibung")).toBeNull();
  fireEvent.click(add);
  expect(await screen.findByLabelText("Beschreibung")).toHaveValue("");
  expect(title).toHaveValue("Junioren");
});

it.each(["create", "edit"] as const)("shows existing descriptions in %s mode", async mode => {
  render(<TargetForm mode={mode} layout="composer" defaultValues={{ description: "Text" }} />);
  expect(await screen.findByLabelText("Beschreibung")).toHaveValue("Text");
  expect(screen.queryByRole("button", { name: /Beschreibung hinzuf/ })).toBeNull();
});
