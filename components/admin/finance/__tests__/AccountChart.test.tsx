// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { AccountChart } from "../AccountChart";
import messages from "@/messages/en.json";

it("bounds large rankings without changing totals or the account opened on the last page", () => {
  const open = vi.fn();
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    id: String(i), name: "Line " + (i + 1), income: true, value: 100000 - i,
    reference: i < 100 ? 100 : null,
  }));
  const view = render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Zurich">
      <AccountChart kind="budget" rows={rows} locale="en" currency="CHF" scope="test" open={open} reference="Base" />
    </NextIntlClientProvider>,
  );
  const count = () => view.container.querySelectorAll("button > i").length;
  const total = () => view.container.querySelector("strong")!.textContent;
  const initial = total();
  expect(count()).toBe(4);
  fireEvent.click(view.getByRole("button", { name: /Browse/ }));
  expect(count()).toBe(25);
  const range = view.getByRole("combobox");
  fireEvent.change(range, { target: { value: "39" } });
  fireEvent.click(view.getByText("Line 1000"));
  fireEvent.click(view.getByText(messages.Finance.explore.details));
  expect(open).toHaveBeenCalledWith("999");
  expect(total()).toBe(initial);
  expect(count()).toBe(25);
  fireEvent.click(view.getByText(messages.Finance.explore.delta));
  expect(range).toHaveValue("0");
  expect(range.querySelectorAll("option")).toHaveLength(4);
  expect(view.getByText(/1000/, { selector: "small" })).toBeVisible();
  fireEvent.click(view.getByText(messages.Finance.explore.less));
  expect(count()).toBe(4);
  expect(view.queryByRole("combobox")).toBeNull();
});
