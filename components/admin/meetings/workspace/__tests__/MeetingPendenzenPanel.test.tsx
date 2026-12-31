// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import MeetingPendenzenPanel from "../MeetingPendenzenPanel";

vi.mock("../MeetingWorkspaceSections", () => ({ MeetingActionRow: () => <span>Demo action</span> }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("only refetches when refreshed, using the latest parent callback", async () => {
  const request = vi.fn(async () => Response.json({ items: [] }));
  vi.stubGlobal("fetch", request);
  const first = vi.fn();
  const latest = vi.fn();
  const props = {
    meetingId: "qa", meetingSlug: "qa", meetingTitle: "Sitzung", meetingDate: new Date(),
    actions: [], canManage: false, onActionsChange: vi.fn(),
  };
  const view = render(<MeetingPendenzenPanel {...props} onSnapshot={first} />);
  await waitFor(() => expect(first).toHaveBeenCalledTimes(1));
  view.rerender(<MeetingPendenzenPanel {...props} onSnapshot={latest} />);
  expect(request).toHaveBeenCalledTimes(1);
  view.rerender(<MeetingPendenzenPanel {...props} onSnapshot={latest} refreshToken={1} />);
  await waitFor(() => expect(latest).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenCalledTimes(2);
  expect(first).toHaveBeenCalledTimes(1);
});

it("keeps the search in place while loading and ignores a late response after refresh", async () => {
  const pending: Array<(response: Response) => void> = [];
  const request = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(() =>
    new Promise<Response>((resolve) => pending.push(resolve)));
  vi.stubGlobal("fetch", request);
  const report = vi.fn();
  const props = {
    meetingId: "qa", meetingSlug: "qa", meetingTitle: "Sitzung", meetingDate: new Date(),
    actions: [], canManage: false, onActionsChange: vi.fn(), onSnapshot: report,
  };
  const view = render(<MeetingPendenzenPanel {...props} />);
  const input = view.getByRole("searchbox");
  fireEvent.change(input, { target: { value: "Muster" } });
  fireEvent.click(view.getByRole("button", { name: "Alle" }));
  expect(request).toHaveBeenCalledTimes(1);
  view.rerender(<MeetingPendenzenPanel {...props} refreshToken={1} />);
  expect(request.mock.calls[0][1].signal?.aborted).toBe(true);
  await act(async () => pending[1](Response.json({ items: [], openCount: 2 })));
  await act(async () => pending[0](Response.json({ items: [], openCount: 5 })));
  expect(report).toHaveBeenCalledTimes(1);
  expect(report).toHaveBeenCalledWith(expect.objectContaining({ openCount: 2 }));
  expect(view.getByRole("searchbox")).toBe(input);
  expect(view.getByRole("status").textContent).toContain("0 Treffer");
});

it("does not flash an incomplete action list while waiting for authorized tasks", async () => {
  let finish!: (response: Response) => void;
  vi.stubGlobal("fetch", () => new Promise<Response>(resolve => { finish = resolve; }));
  const view = render(<MeetingPendenzenPanel
    meetingId="qa" meetingSlug="qa" meetingTitle="Test" meetingDate={new Date()}
    actions={[{id:"qa", title:"Demo action", description:null, expectedOutcome:null, owner:null, ownerPersonId:null, dueDate:null, status:"OPEN", linkedRefs:null}]} canManage={false} onActionsChange={vi.fn()} expectedOpenCount={3}
  />);
  expect(view.container.querySelector('[aria-busy="true"] [aria-hidden="true"]')).toBeTruthy();
  expect(view.queryByText("Demo action")).toBeNull();
  expect(view.getByRole("searchbox").hasAttribute("disabled")).toBe(false);
  await act(async () => finish(Response.json({ items: [] })));
  expect(view.container.querySelector('[aria-busy="true"]')).toBeNull();
  expect(view.getByText("Demo action")).toBeTruthy();
});
