// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CommunicationMessageCard } from "../CommunicationMessageCard";
import type { InboxConversationMessage } from "../../inbox/inbox-workspace-types";

const message: InboxConversationMessage = {
  id: "synthetic", direction: "OUTBOUND", status: "DRAFT",
  fromAddress: null, bodyText: "Synthetische Nachricht", bodyHtmlSanitized: null,
  sentAt: null, receivedAt: null, deliveryError: null,
};

describe("semantic delivery status", () => {
  it.each([
    ["DRAFT", "neutral", "Entwurf"],
    ["QUEUED", "waiting", "Versand unbestätigt · Bitte nicht erneut senden"],
    ["SENDING", "progress", "Wird gesendet"],
    ["SENT", "waiting", "Versendet · Keine Zustellbestätigung"],
    ["DELIVERED", "success", "Zugestellt"],
    ["FAILED", "danger", "Versand fehlgeschlagen"],
  ])("retains the actual delivery meaning for %s", (status, tone, label) => {
    const markup = renderToStaticMarkup(<CommunicationMessageCard message={{ ...message, status }} recordDelivery recordContext />);
    expect(markup).toContain(`data-sce-status-tone="${tone}"`);
    expect(markup).toContain(label);
  });

  it("does not add a success signal for unknown future statuses", () => {
    const markup = renderToStaticMarkup(<CommunicationMessageCard message={{ ...message, status: "UNKNOWN" }} recordDelivery />);
    expect(markup).not.toContain("data-sce-status-tone");
  });

  it("distinguishes a received reply from an outbound delivery confirmation", () => {
    const markup = renderToStaticMarkup(<CommunicationMessageCard message={{ ...message, direction: "INBOUND", status: "RECEIVED" }} recordContext />);
    expect(markup).toContain('data-sce-status-tone="success"');
    expect(markup).toContain("Antwort erhalten");
    expect(markup).not.toContain("Zugestellt");
  });
});
