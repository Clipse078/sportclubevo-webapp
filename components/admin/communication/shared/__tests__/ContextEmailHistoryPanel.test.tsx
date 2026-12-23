// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ContextEmailHistoryPanel, contextEmailHistoryHref } from "@/components/admin/communication/shared/ContextEmailHistoryPanel";

const baseHref = "/dashboard/sponsoring/sponsor-a";
const item = { id: "thread-a", subject: "Contract", status: "OPEN", mailboxOrganization: "ARCHIVED", lastMessageAt: "2026-12-23T12:00:00Z", latestMessage: { direction: "INBOUND", fromAddress: "person@example.com", fromDisplayName: "Contact", toAddresses:["club@example.com"], status:"RECEIVED", attachmentCount: 2 } };

describe("shared context email workspace", () => {
  it("uses the same contextual route for pagination and drill-down", () => {
    expect(contextEmailHistoryHref(baseHref,{ communicationCursor:"history-1",communicationThread:"thread-1" })).toBe(baseHref+"?communicationCursor=history-1&communicationThread=thread-1#context-email-history");
    render(<ContextEmailHistoryPanel baseHref={baseHref} state="ready" items={[item]} nextCursor="next" />);
    expect(screen.getByRole("link",{name:/Contract/}).getAttribute("href")).toContain("communicationThread=thread-a");
    expect(screen.getByRole("link",{name:"Weitere Konversationen"}).getAttribute("href")).toContain("communicationCursor=next");
    expect(screen.getByText(/Archiviert/)).toBeTruthy();
    expect(screen.queryByRole("button",{name:/senden/i})).toBeNull();
  });
  it("shows the actual recipient, not the club's own mailbox, for an outbound item", () => {
    render(<ContextEmailHistoryPanel baseHref={baseHref} state="ready" items={[{...item,latestMessage:{...item.latestMessage,direction:"OUTBOUND",status:"SENT",fromAddress:"club@example.com",toAddresses:["partner@example.com"]}}]} />);
    expect(screen.getByText("Ausgehend · An: partner@example.com")).toBeTruthy();
    expect(screen.queryByText(/Von: club@example.com/)).toBeNull();
  });
  it("does not show mailbox or thread navigation when denied", () => {
    render(<ContextEmailHistoryPanel baseHref={baseHref} state="denied" items={[item]} />);
    expect(screen.queryByText("Contract")).toBeNull();
    expect(screen.queryByRole("link",{name:/Kommunikationscenter öffnen/})).toBeNull();
  });
  it("renders explicit failure feedback with retry, not an empty success", () => {
    render(<ContextEmailHistoryPanel baseHref={baseHref} state="unavailable" />);
    expect(screen.getByRole("status").textContent).toContain("konnte nicht geladen");
    expect(screen.getByRole("link",{name:"Erneut laden"})).toBeTruthy();
  });
});
