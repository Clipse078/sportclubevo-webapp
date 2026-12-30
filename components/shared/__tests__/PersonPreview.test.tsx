/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { PersonPreview } from "../PersonPreview";

vi.mock("next/image", () => ({
  default: function Image(props: React.ImgHTMLAttributes<HTMLImageElement>) {
    const { ...rest } = props;
    delete (rest as Record<string, unknown>).unoptimized;
    // The mock does not perform any network request.
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...rest} alt={rest.alt ?? ""} />;
  },
}));
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("shared SCE person preview", () => {
  it("opens the card through an accessible tap / keyboard activation and closes on Escape", async () => {
    render(<PersonPreview name="Fixture Person" club="Synthetic club" role="Sitzungsleitung" attendance="Anwesend" />);
    const trigger = screen.getByRole("button", { name: "Personenkarte für Fixture Person" });
    fireEvent.click(trigger);
    const card = await screen.findByRole("dialog", { name: "Fixture Person" }, { timeout: 5000 });
    expect(card.textContent).toContain("Synthetic club");
    expect(card.textContent).toContain("Sitzungsleitung");
    expect(card.textContent).toContain("Anwesend");
    expect(card.querySelector(".size-24")?.textContent).toBe("FP");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(card, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  }, 10000);
  it("uses the current top-layer dialog and opens using the keyboard", async () => {
    const user = userEvent.setup();
    render(<dialog open aria-label="Existing task workspace"><PersonPreview name="Nested Person"/></dialog>);
    const trigger = screen.getByRole("button", {name:"Personenkarte für Nested Person"});
    trigger.focus();
    await user.keyboard("{Enter}");
    const card = await screen.findByRole("dialog", { name:"Nested Person" });
    expect(card.closest("dialog")?.getAttribute("aria-label")).toBe("Existing task workspace");
    expect(fireEvent.keyDown(card, { key: "Escape", cancelable: true })).toBe(false);
    await waitFor(() => expect(screen.queryByRole("dialog", {name:"Nested Person"})).toBeNull());
    expect(fireEvent.keyDown(trigger, { key: "Escape", cancelable: true })).toBe(true);
  });
  it("leaves the name's existing assignment action accessible and separate", async () => {
    const assign = vi.fn();
    render(<PersonPreview name="Fixture Owner" size={20} contextLabel="Verantwortlich"
      primaryAction={<button type="button" onClick={assign}>Fixture Owner ändern</button>} />);
    const name = screen.getByRole("button", { name: "Fixture Owner ändern" });
    const preview = screen.getByRole("button", { name: "Personenkarte für Fixture Owner" });
    expect(preview.contains(name)).toBe(false);
    expect(name.closest("button")).toBe(name);
    fireEvent.click(name);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(preview);
    expect((await screen.findByRole("dialog")).textContent).toContain("Verantwortlich");
    expect(assign).toHaveBeenCalledTimes(1);
    fireEvent.click(name);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(assign).toHaveBeenCalledTimes(2);
  });
  it("allows only one open card and clears stale identity content", async () => {
    const renderPeople = (name: string) => <>
      <PersonPreview name={name} /><PersonPreview name="Second Person" />
    </>;
    const { rerender } = render(renderPeople("First Person"));
    fireEvent.click(screen.getByRole("button", { name: "Personenkarte für First Person" }));
    await screen.findByRole("dialog", { name: "First Person" });
    fireEvent.click(screen.getByRole("button", { name: "Personenkarte für Second Person" }));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(screen.getByRole("dialog", { name: "Second Person" })).toBeTruthy();
    rerender(<PersonPreview name="New authorized identity" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Second Person")).toBeNull();
  });
  it("keeps the printed label outside the overlay and issues no profile fetch", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    const { container } = render(<PersonPreview name="Fixture Person" role="Mitglied" />);
    const printLabel = container.querySelector(".print\\:block");
    expect(printLabel?.textContent).toContain("Fixture Person");
    fireEvent.click(screen.getByRole("button", { name: "Personenkarte für Fixture Person" }));
    const card = await screen.findByRole("dialog");
    expect(card.className).toContain("print:hidden");
    expect(card.querySelector("a, input, [type=email]")).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Personenkarte schliessen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("opens after deliberate name hover, never on a brief pass", async () => {
    render(<PersonPreview name="Hover Person" />);
    const trigger = screen.getByRole("button", { name: "Personenkarte für Hover Person" });
    const wrapper = trigger.parentElement!;
    fireEvent.mouseEnter(wrapper);
    fireEvent.mouseLeave(wrapper);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 360)); });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.mouseEnter(wrapper);
    await screen.findByRole("dialog", { name: "Hover Person" }, { timeout: 1000 });
    fireEvent.click(screen.getByRole("button", { name: "Personenkarte schliessen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

it("projects only the provided current assignments and an existing local profile link", async () => {
  const { rerender } = render(<PersonPreview name="Directory Person"
    assignments={["Team A", "Team A", "Committee B", "Unused C"]} contextLabel="Trainer"
    profileHref="/dashboard/persons/fixture-person" />);
  fireEvent.click(screen.getByRole("button", { name: "Personenkarte für Directory Person" }));
  const card = await screen.findByRole("dialog");
  expect(card.textContent).toContain("Team A");
  expect(card.textContent).toContain("Committee B");
  expect(card.textContent).not.toContain("Unused C");
  expect(screen.getByRole("link", { name: "Profil öffnen" })).toHaveAttribute("href", "/dashboard/persons/fixture-person");
  rerender(<PersonPreview name="Directory Person" profileHref="//example.invalid/person" />);
  fireEvent.click(screen.getByRole("button", { name: "Personenkarte für Directory Person" }));
  await screen.findByRole("dialog");
  expect(screen.queryByRole("link")).toBeNull();
});

it("bridges the pointer gap, dismisses outside, and returns focus after keyboard open", async () => {
  render(<PersonPreview name="Bridge Person" />);
  const trigger = screen.getByRole("button", {name:"Personenkarte für Bridge Person"});
  const wrapper = trigger.parentElement!;
  fireEvent.mouseEnter(wrapper);
  const card = await screen.findByRole("dialog", {name:"Bridge Person"}, {timeout:5000});
  fireEvent.mouseLeave(wrapper);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 80)); });
  fireEvent.mouseEnter(card);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 280)); });
  expect(screen.getByRole("dialog", {name:"Bridge Person"})).toBe(card);
  fireEvent.pointerDown(document.body);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  trigger.focus();
  await userEvent.setup().keyboard("{Enter}");
  const explicit = await screen.findByRole("dialog", {name:"Bridge Person"});
  await waitFor(() => expect(explicit.contains(document.activeElement)).toBe(true));
  await userEvent.setup().keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
}, 12000);
