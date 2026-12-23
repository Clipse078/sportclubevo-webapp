import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PersonConsentMailStatus } from "../../../components/admin/persons/PersonConsentMailStatus";
import { encryptSentRecipient } from "../invitation-outbox-crypto";
import { readPersonConsentMailStatus } from "../person-mail-status";

const key = Buffer.alloc(32, 12);
const address = "guardian@example.invalid";
const scope = { tenantId: "tenant-a", deliveryId: "delivery-a", invitationId: "invitation-a" };
const sentAt = new Date("2026-12-23T09:04:05.000Z");
const envelope = encryptSentRecipient(scope, address, key, "retained");
const env = { SCE_CONSENT_INVITATION_KEYS: JSON.stringify({ retained: key.toString("base64") }) };
const sent = { id: scope.deliveryId, invitationId: scope.invitationId, sentAt, sentRecipientEnvelope: envelope };
function fixture(row: typeof sent | null, unresolved = false) {
  const findFirst = vi.fn().mockResolvedValueOnce(row).mockResolvedValueOnce(unresolved ? { id: "other-attempt" } : null);
  const db = { consentInvitationDelivery: { findFirst } } as unknown as Parameters<typeof readPersonConsentMailStatus>[0];
  return { db, findFirst };
}
describe("person privacy mail status", () => {
  it("reads only two bounded subject/tenant requests and shows the actual accepted address, even with sending disabled", async () => {
    const { db, findFirst } = fixture(sent);
    const result = await readPersonConsentMailStatus(db, scope.tenantId, "minor", true, env);
    expect(result).toEqual({ kind: "sent", sentAt, recipient: address, recipientState: "known", uncertain: false });
    expect(findFirst).toHaveBeenCalledTimes(2);
    for (const [args] of findFirst.mock.calls) {
      expect(args.where.tenantId).toBe(scope.tenantId);
      expect(args.where.invitation).toEqual({ tenantId: scope.tenantId, subjectPersonId: "minor" });
    }
    const html = renderToStaticMarkup(<PersonConsentMailStatus status={result} />);
    expect(html).toContain("Datenschutz-Mail · Gesendet");
    expect(html).toContain(address);
    expect(html).toContain(sentAt.toISOString());
    expect(html).toContain("10:04:05");
    expect(html).not.toContain(envelope);
  });
  it("distinguishes no send, unresolved attempts, legacy evidence and database failure", async () => {
    expect(await readPersonConsentMailStatus(fixture(null).db, scope.tenantId, "minor", true, env)).toEqual({kind:"not-sent"});
    expect(await readPersonConsentMailStatus(fixture(null, true).db, scope.tenantId, "minor", true, env)).toEqual({kind:"uncertain"});
    const historical = fixture({...sent, sentRecipientEnvelope: ""});
    expect(await readPersonConsentMailStatus(historical.db, scope.tenantId, "minor", true, env)).toMatchObject({kind:"sent",recipient:null,recipientState:"legacy"});
    const broken = fixture(null);
    broken.findFirst.mockReset().mockRejectedValue(new Error("unavailable"));
    expect(await readPersonConsentMailStatus(broken.db, scope.tenantId, "minor", true, env)).toEqual({kind:"unavailable"});
  });
  it("preserves existing contact restrictions and fails closed on an unavailable key or foreign ciphertext", async () => {
    const restricted = fixture(sent);
    const result = await readPersonConsentMailStatus(restricted.db, scope.tenantId, "minor", false, env);
    expect(restricted.findFirst.mock.calls[0][0].select.sentRecipientEnvelope).toBe(false);
    expect(result).toMatchObject({kind:"sent",recipient:null,recipientState:"restricted"});
    expect(renderToStaticMarkup(<PersonConsentMailStatus status={result}/>)).not.toContain(address);
    expect(await readPersonConsentMailStatus(fixture(sent).db, scope.tenantId, "minor", true, {})).toMatchObject({recipientState:"unavailable",recipient:null});
    expect(await readPersonConsentMailStatus(fixture(sent).db, "foreign", "minor", true, env)).toMatchObject({recipientState:"unavailable",recipient:null});
    expect(await readPersonConsentMailStatus(fixture(sent,true).db, scope.tenantId, "minor", true, env)).toMatchObject({kind:"sent",uncertain:true});
  });
});
