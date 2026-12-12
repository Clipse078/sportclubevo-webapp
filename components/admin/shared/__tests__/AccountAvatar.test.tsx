/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { accountInitials } from "@/lib/people/identity";
import { AccountAvatar } from "../AccountAvatar";

it("falls back to initials and retries on a fresh URL at all display sizes", () => {
  for (const size of [28, 40, 48, 80] as const) {
    const view = (imageUrl: string | null) => (
      <AccountAvatar initials="AM" imageUrl={imageUrl} size={size} />
    );
    const { container, rerender, unmount } = render(view("/old.png"));
    fireEvent.error(container.querySelector("img")!);
    expect(screen.getByText("AM")).toBeInTheDocument();
    rerender(view("/new.png"));
    expect(container.querySelector("img")?.src).toBe(new URL("/new.png", document.baseURI).href);
    rerender(view(null));
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("AM")).toBeInTheDocument();
    unmount();
  }
});

it("uses the same initials for whitespace, multi-part names and missing names", () => {
  expect(accountInitials("  Éva Marie ", "von Berg")).toBe("ÉV");
  expect(accountInitials(" ", "")).toBe("M");
});
