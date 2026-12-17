// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SportingActivityDetailLink } from "../SportingActivityDetailLink";

const detail = vi.hoisted(() => ({ openFromHref: vi.fn() }));
vi.mock("../SportingActivityDetailProvider", () => ({
  useOptionalSportingActivityDetail: vi.fn(() => detail),
}));
vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: React.ComponentProps<"a"> & { prefetch?: boolean | null }) =>
    <a {...props} data-prefetch={String(prefetch !== false)} />,
}));

it.each(["event", "training-session"])("skips the full %s page when opening an activity sheet", kind => {
  const href = "/dashboard/activity/" + kind + "/example";
  render(<SportingActivityDetailLink href={href}>Details</SportingActivityDetailLink>);
  const link = screen.getByRole("link");
  expect(link).toHaveAttribute("href", href);
  expect(link).toHaveAttribute("data-prefetch", "false");
  expect(fireEvent.click(link)).toBe(false);
  expect(detail.openFromHref).toHaveBeenCalledWith(href, link);
});

it("preserves the default for a different destination and honours explicit opt-out", () => {
  const view = render(<SportingActivityDetailLink href="/dashboard">Home</SportingActivityDetailLink>);
  expect(screen.getByRole("link")).toHaveAttribute("data-prefetch", "true");
  view.rerender(<SportingActivityDetailLink href="/dashboard" prefetch={false}>Home</SportingActivityDetailLink>);
  expect(screen.getByRole("link")).toHaveAttribute("data-prefetch", "false");
});
