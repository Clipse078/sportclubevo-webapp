/** @vitest-environment jsdom */
import { render, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import OptionalTaskDescription from "../OptionalTaskDescription";

const loaded = vi.hoisted(() => vi.fn());
vi.mock("../../TaskDescriptionFormField", () => {
  loaded();
  return { default: ({ inputId }: { inputId: string }) =>
    <input id={inputId} name="description" aria-label="Text" /> };
});

it("loads only on request and clears the description when a new task starts", async () => {
  const submit = vi.fn();
  const view = (key: number, pending = false) => (
    <form onSubmit={submit}>
      <OptionalTaskDescription key={key} pending={pending} inputId="task-detail" />
    </form>
  );
  const ui = render(view(1, true));
  const data = () => new FormData(ui.container.querySelector("form")!).getAll("description");
  expect(ui.getByRole("button")).toBeDisabled();
  ui.rerender(view(1));
  expect(data()).toEqual([""]);
  expect(loaded).not.toHaveBeenCalled();
  fireEvent.click(ui.getByRole("button"));
  const field = await ui.findByLabelText("Text");
  expect(field.id).toBe("task-detail");
  fireEvent.change(field, { target: { value: "Note" } });
  ui.rerender(view(1));
  expect(data()).toEqual(["Note"]);
  ui.rerender(view(2));
  expect(data()).toEqual([""]);
  expect(ui.getByRole("button")).toBeEnabled();
  expect(submit).not.toHaveBeenCalled();
  expect(loaded).toHaveBeenCalledTimes(1);
});
