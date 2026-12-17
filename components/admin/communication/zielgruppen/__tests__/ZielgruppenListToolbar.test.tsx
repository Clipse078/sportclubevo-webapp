// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ZielgruppenListToolbar from "../ZielgruppenListToolbar";

const route = vi.hoisted(() => ({ push: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: route.push }),
  useSearchParams: () => new URLSearchParams(route.query),
}));
vi.mock("../ZielgruppeCreateTrigger", () => ({ default: () => <button>Neue Zielgruppe</button> }));
afterEach(() => { cleanup(); route.push.mockClear(); route.query = ""; });

it("keeps the icon inset and clears the displayed query on a filter reset without a blur redirect", () => {
  route.query = "q=Team&status=archived";
  const view = render(<ZielgruppenListToolbar canManage={false} />);
  const field = screen.getByRole("searchbox");
  expect(field).toHaveClass("fca-search-input");
  fireEvent.blur(field);
  expect(route.push).not.toHaveBeenCalled();
  route.query = "";
  view.rerender(<ZielgruppenListToolbar canManage={false} />);
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(screen.queryByText("Neue Zielgruppe")).toBeNull();
});

it("combines a pending query and status in a single navigation", () => {
  render(<ZielgruppenListToolbar canManage />);
  fireEvent.change(screen.getByRole("searchbox"), {target:{value:" Team & Club "}});
  fireEvent.change(screen.getByRole("combobox"), {target:{value:"archived"}});
  expect(route.push).toHaveBeenCalledTimes(1);
  expect(route.push).toHaveBeenCalledWith("/dashboard/communication/zielgruppen?status=archived&q=Team+%26+Club");
});

it("submits from the icon, retaining the status and removing an empty search", () => {
  route.query = "status=all&q=test";
  render(<ZielgruppenListToolbar canManage />);
  fireEvent.change(screen.getByRole("searchbox"), {target:{value:""}});
  fireEvent.click(screen.getByRole("button",{name:"Suche ausführen"}));
  expect(route.push).toHaveBeenCalledWith("/dashboard/communication/zielgruppen?status=all");
});
