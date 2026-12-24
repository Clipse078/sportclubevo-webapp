// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ContextEmailHistoryPanel, contextEmailHistoryHref } from "@/components/admin/communication/shared/ContextEmailHistoryPanel";

const baseHref = "/dashboard/sponsoring/sponsor-a";
const item = { id: "thread-a", subject: "Contract", status: "OPEN", mailboxOrganization: "ARCHIVED", lastMessageAt: "2026-12-23T12:00:00Z", latestMessage: { direction: "INBOUND", fromAddress: "person@example.com", fromDisplayName: "Contact", toAddresses:["club@example.com"], status:"RECEIVED", attachmentCount: 2 } };

describe("shared context email workspace", () => {
  it("keeps the overview timeline below private comments and links to the dedicated communication tab", () => {
    const page = readFileSync("app/(admin)/dashboard/sponsoring/[id]/page.tsx", "utf8");
    const overview = page.slice(page.indexOf("const [organisation, categories"));
    const focused = page.slice(page.indexOf("if (communicationOnly)"),page.indexOf("const [organisation, categories"));
    const commentsLink = overview.indexOf('href="#sponsor-comments"');
    const communicationLink = overview.indexOf('href={baseHref+"?bereich=kommunikation#context-email-history"}');
    const comments = overview.indexOf('id="sponsor-comments"');
    const communication = overview.indexOf('id="context-email-history"');
    expect(focused).toContain("SponsorContextCommunication");
    expect(focused).not.toMatch(/<EngagementDesk|<SponsorOrganisationInternalComments|<SponsorOrganisationWorkspace/);
    expect(commentsLink).toBeGreaterThan(-1);
    expect(communicationLink).toBeGreaterThan(commentsLink);
    expect(comments).toBeGreaterThan(-1);
    expect(communication).toBeGreaterThan(comments);
  });
  it("uses message-first copy without suggesting that compose is already available", () => {
    render(<ContextEmailHistoryPanel baseHref={baseHref} state="ready" />);
    expect(screen.getByText("Noch keine verknüpften Nachrichten.")).toBeTruthy();
    expect(screen.getByText(/Lesemodus/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /senden/i })).toBeNull();
  });
  it("uses the same contextual route for pagination and drill-down", () => {
    expect(contextEmailHistoryHref(baseHref,{ communicationCursor:"history-1",communicationThread:"thread-1" })).toBe(baseHref+"?communicationCursor=history-1&communicationThread=thread-1#context-email-history");
    expect(contextEmailHistoryHref(baseHref+"?bereich=kommunikation",{recordBefore:"message-1"})).toBe(baseHref+"?bereich=kommunikation&recordBefore=message-1#context-email-history");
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
