/** @vitest-environment jsdom */
import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PersonDirectory from "../PersonDirectory";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: React.ComponentProps<"a"> & { prefetch?: boolean | null }) =>
    <a {...props} data-auto={String(prefetch !== false)} />,
}));

it("bounds initial rows and searches beyond the visible batch", () => {
  const people = Array.from({ length: 1000 }, (_, i) => ({
    id: String(i), name: "Example " + i, firstName: "Example", lastName: String(i),
    email: null, phone: null, imageUrl: null, isActive: true,
    isTrainer: false, isPlayer: false, assignments: [],
  }));
  const view = render(<PersonDirectory persons={people} orgUnits={[]} teams={[]} />);
  const links = () => view.container.querySelectorAll("a[href]");
  expect(links()).toHaveLength(40);
  expect(view.container.querySelector("[data-auto=true]")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: /Weitere 40/ }));
  expect(links()).toHaveLength(80);
  expect(links()[40]).toHaveFocus();
  const input = view.getByPlaceholderText(/Name oder E-Mail/);
  fireEvent.change(input, { target: { value: "Example 999" } });
  expect(links()).toHaveLength(1);
  expect(links()[0]).toHaveAttribute("href", "/dashboard/persons/999");
  fireEvent.change(input, { target: { value: "" } });
  expect(links()).toHaveLength(40);
});
