// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { FinanceWorkspaceDisclosure } from "../FinanceWorkspaceDisclosure";

afterEach(cleanup);

describe("Finance editor disclosure", () => {
  it.each(["row", "stacked"] as const)("keeps a %s draft private until reopened", variant => {
    const view = render(
      <FinanceWorkspaceDisclosure title="Forecast" variant={variant} expandLabel="Show" collapseLabel="Hide" preserveDraft>
        <input aria-label="Amount" />
      </FinanceWorkspaceDisclosure>,
    );
    const toggle = view.getByRole("button");
    expect(view.queryByLabelText("Amount")).toBeNull();
    fireEvent.click(toggle);
    const input = view.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "12.3" } });
    fireEvent.click(toggle);
    expect(view.queryByRole("textbox")).toBeNull();
    fireEvent.click(toggle);
    expect(view.getByRole("textbox")).toBe(input);
    expect(input.value).toBe("12.3");
  });
});
