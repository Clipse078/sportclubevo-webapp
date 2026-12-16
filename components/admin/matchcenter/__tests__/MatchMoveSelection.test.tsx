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

it("requests training approval with local time and preserves the current booking",async()=>{
  const training={date:"2027-03-03",startsAt:"17:30",endsAt:"19:00",timezone:"Europe/Zurich"};
  const slot={date:"2027-03-04",startsAt:"17:30",endsAt:"19:00",offset:0,days:1};
  const request=vi.fn().mockResolvedValueOnce(Response.json({resources:["Platz 1"],people:15,slots:[slot]}))
    .mockResolvedValueOnce(Response.json({status:"PENDING"},{status:202}));
  vi.stubGlobal("fetch",request);
  render(<MatchMove id="t1" available planner={{training,close:vi.fn()}}/>);
  fireEvent.click(await screen.findByRole("button",{name:/Empfohlen/}));
  expect(request.mock.calls[0][0]).toBe("/api/training-sessions/t1/reschedule?days=2");
  fireEvent.click(screen.getByRole("button",{name:/Verschiebung anfragen/}));
  expect(await screen.findByText(/Beim Spielbetrieb eingereicht/)).toBeVisible();
  expect(request.mock.calls[1]).toEqual(["/api/training-sessions/t1/reschedule",{
    method:"PATCH", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({date:slot.date,startsAt:slot.startsAt,endsAt:slot.endsAt}),
  }]);
});

it("focuses the planner region and closes a pending request without resubmitting",async()=>{
  const pending={date:"2027-03-04",startsAt:"17:30",endsAt:"19:00"};
  const close=vi.fn();
  const request=vi.fn().mockResolvedValue(Response.json({pending,resources:[],people:0,slots:[]}));
  vi.stubGlobal("fetch",request);
  render(<MatchMove id="t1" available planner={{close,training:{...pending,timezone:"Europe/Zurich"}}}/>);
  const panel=screen.getByRole("region",{name:"Termin verschieben"});
  expect(panel).toHaveFocus();
  expect(await screen.findByText(/Anfrage offen/)).toHaveTextContent("17:30–19:00");
  expect(screen.queryByRole("button",{name:/Verschiebung anfragen/})).toBeNull();
  fireEvent.keyDown(panel,{key:"Escape"});
  expect(close).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledTimes(1);
});
