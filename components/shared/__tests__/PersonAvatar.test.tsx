// @vitest-environment jsdom
import { expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { PersonAvatar } from "../PersonAvatar";

it("keeps initials after an error and restores a replacement photo", () => {
  const view = (imageUrl?: string) => <PersonAvatar name="Ana María Keller" imageUrl={imageUrl} />;
  const { container, rerender } = render(view("/profile.png"));
  const img = container.querySelector("img")!;
  expect(img.alt).toBe("");
  fireEvent.error(img);
  expect(container.textContent).toBe("AK");
  rerender(view("/changed.png"));
  expect(container.querySelector("img")?.src).toBe(new URL("/changed.png", document.baseURI).href);
  rerender(view("javascript:bad"));
  expect(container.textContent).toBe("AK");
  rerender(<PersonAvatar name="  Élodie  " />);
  expect(container.textContent).toBe("É");
});
