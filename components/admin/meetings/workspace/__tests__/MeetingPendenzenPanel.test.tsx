// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import MeetingPendenzenPanel from "../MeetingPendenzenPanel";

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
