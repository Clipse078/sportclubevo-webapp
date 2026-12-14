/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import MatchMove from "../MatchMove";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("retains selected times without refetching and clears them when filters change", async () => {
  const original = { date: "2027-03-03", startsAt: "17:30", endsAt: "19:00" };
  const slots = [
    { ...original, date: "2027-03-04", offset: 0, days: 1 },
    { ...original, date: "2027-03-02", startsAt: "16:30", endsAt: "18:00", offset: -60, days: -1 },
  ];
  const fetcher = vi.fn(async () => Response.json({
    original, timezone: "Europe/Zurich", slots, resources: [], people: 0,
  }));
  vi.stubGlobal("fetch", fetcher);
  render(<MatchMove id="fixture" available>{null}</MatchMove>);
  fireEvent.click(screen.getByRole("button", { name: "Spiel verschieben" }));
  const pick = await screen.findByRole("button", { name: /Empfohlen/ });
  fireEvent.click(pick);
  expect(pick.getAttribute("aria-pressed")).toBe("true");
  const select = screen.getByRole("combobox", { name: /Weitere freie Zeiten/ }) as HTMLSelectElement;
  expect(select.value).toBe("2027-03-04 17:30");
  expect(select.options[1].text).toContain("16:30–18:00");
  fireEvent.change(select, { target: { value: "2027-03-02 16:30" } });
  expect(screen.getByRole("button", { name: /Verschiebung anfragen/ }).textContent).toContain("16:30");
  fireEvent.click(screen.getByRole("button", { name: "Gleich" }));
  expect(select.options).toHaveLength(2);
  expect(screen.queryByRole("button", { name: /Verschiebung anfragen/ })).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.click(pick);
  fireEvent.change(screen.getByRole("combobox", { name: /Tage rund/ }), { target: { value: "7" } });
  await screen.findByRole("button", { name: /Empfohlen/ });
  expect(screen.queryByRole("button", { name: /Verschiebung anfragen/ })).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
});
