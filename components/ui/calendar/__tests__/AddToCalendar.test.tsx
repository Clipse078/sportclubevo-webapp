/**
 * @vitest-environment jsdom
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import messages from "@/messages/de.json";
import { AddToCalendar } from "../AddToCalendar";
import { SendEventInvitations } from "@/components/admin/participation/SendEventInvitations";

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) { this.setAttribute("open", ""); },
  });
});
afterEach(() => { vi.restoreAllMocks(); });

describe("SCE invitation flows", () => {
  it.each(["apple", "outlook", "google", "other"] as const)("preselects %s without a calendar write", async (destination) => {
    const request = vi.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 404 }));
    render(
      <NextIntlClientProvider locale="de" messages={messages} timeZone="Europe/Zurich">
        <AddToCalendar resourceKey="meeting:vl" title="VL-Sitzung" status="scheduled"
          scheduleLabel="19:00" destination={destination} />
      </NextIntlClientProvider>,
    );
    const dialog = screen.getByRole("dialog");
    expect(request).not.toHaveBeenCalled();
    const options = within(dialog).getAllByRole("button");
    expect(options).toHaveLength(2);
    fireEvent.click(within(dialog).getByText(messages.PersonalDashboard.calendar.add[destination]));
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({ resourceKey: "meeting:vl", provider: destination });
    expect(await within(dialog).findByText(messages.PersonalDashboard.calendar.add.error)).toBeTruthy();
  });

  it("previews first and sends only after the organiser confirms", async () => {
    const request = vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(Response.json({ count: 2, version: "review", skipped: 1, alreadySent: 0 }))
      .mockResolvedValueOnce(Response.json({ sent: 1, failed: 1, skipped: 1, alreadySent: 0 }));
    render(<SendEventInvitations resourceKey="meeting:vl" />);
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Einladungen senden" }));
    const send = await screen.findByRole("button", { name: "Jetzt per E-Mail einladen" });
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body)).action).toBe("preview");
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Fehler: 1"));
    expect(JSON.parse(String(request.mock.calls[1]?.[1]?.body))).toEqual({
      action: "send", resourceKey: "meeting:vl", version: "review",
    });
  });
});
