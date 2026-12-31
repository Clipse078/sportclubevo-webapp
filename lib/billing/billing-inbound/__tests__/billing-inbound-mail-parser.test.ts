import { describe, expect, it } from "vitest";
import { parseInboundBillingEmailSource } from "../billing-inbound-mail-parser";

const sampleMime = [
  "From: Customer <customer@club.test>",
  "To: billing@sportclubevo.com",
  "Cc: cc@club.test",
  "Subject: Re: Invoice 2026-000003",
  "Message-ID: <inbound-1@club.test>",
  "In-Reply-To: <outbound-1@sportclubevo.com>",
  "References: <outbound-1@sportclubevo.com>",
  "Date: Sun, 14 Sep 2026 12:00:00 +0000",
  "MIME-Version: 1.0",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "Thanks for the invoice.",
].join("\r\n");

describe("billing inbound mail parser", () => {
  it("parses core headers and bodies from MIME", async () => {
    const parsed = await parseInboundBillingEmailSource(Buffer.from(sampleMime));
    expect(parsed.senderAddress).toBe("customer@club.test");
    expect(parsed.toAddresses).toContain("billing@sportclubevo.com");
    expect(parsed.ccAddresses).toContain("cc@club.test");
    expect(parsed.subject).toContain("2026-000003");
    expect(parsed.textBody).toContain("Thanks");
    expect(parsed.internetMessageId).toBe("inbound-1@club.test");
    expect(parsed.inReplyTo).toBe("outbound-1@sportclubevo.com");
  });
});

it("preserves both the safe plain-text fallback and original HTML for an HTML-only billing message", async () => {
  const source=Buffer.from([
    "From: Fixture <fixture@example.test>",
    "To: billing@example.test",
    "Subject: HTML receipt",
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=utf-8",
    "",
    "<html><body><p>Fixture HTML only</p><p>Reference &amp; amount</p></body></html>",
  ].join("\r\n"));
  const parsed=await parseInboundBillingEmailSource(source);
  expect(parsed.htmlBody).toContain("<p>Fixture HTML only</p>");
  expect(parsed.textBody).toContain("Fixture HTML only");
  expect(parsed.textBody).toContain("Reference & amount");
});
