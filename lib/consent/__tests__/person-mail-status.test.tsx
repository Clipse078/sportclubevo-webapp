import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PersonConsentMailStatus } from "../../../components/admin/persons/PersonConsentMailStatus";
import { readPersonConsentMailStatus } from "../person-mail-status";

const sentAt = new Date("2026-12-23T09:04:05.000Z");
function fixture(row: {sentAt: Date | null} | null, unresolved = false) {
  const findFirst = vi.fn().mockResolvedValueOnce(row).mockResolvedValueOnce(unresolved ? { id: "other-attempt" } : null);
  const db = { consentInvitationDelivery: { findFirst } } as unknown as Parameters<typeof readPersonConsentMailStatus>[0];
  return { db, findFirst };
}

describe("person privacy mail status (no recipient capture)", () => {
  it("reads two bounded tenant and subject queries with no recipient or provider ID selected", async () => {
    const { db, findFirst } = fixture({sentAt});
    const result = await readPersonConsentMailStatus(db, "tenant-a", "minor");
    expect(result).toEqual({ kind: "sent", sentAt, uncertain: false });
    expect(findFirst).toHaveBeenCalledTimes(2);
    for (const [args] of findFirst.mock.calls) {
      expect(args.where.tenantId).toBe("tenant-a");
      expect(args.where.invitation).toEqual({ tenantId: "tenant-a", subjectPersonId: "minor" });
    }
    expect(findFirst.mock.calls[0][0].where).toMatchObject({state:"SENT",providerMessageId:{not:null}});
    expect(findFirst.mock.calls[0][0].select).toEqual({sentAt:true});
    expect(findFirst.mock.calls[1][0].select).toEqual({id:true});
    expect(findFirst.mock.calls[1][0].where.OR).toContainEqual({state:"SENT",providerMessageId:null});
    const html = renderToStaticMarkup(<PersonConsentMailStatus status={result} />);
    expect(html).toContain("Datenschutz-Mail · Gesendet");
    expect(html).toContain(sentAt.toISOString());
    expect(html).toContain("10:04:05");
    expect(html).not.toContain("An:");
  });
  it("distinguishes absent, unresolved, and unavailable evidence", async () => {
    expect(await readPersonConsentMailStatus(fixture(null).db, "tenant-a", "minor")).toEqual({kind:"not-sent"});
    expect(await readPersonConsentMailStatus(fixture(null,true).db, "tenant-a", "minor")).toEqual({kind:"uncertain"});
    const broken = fixture(null);
    broken.findFirst.mockReset().mockRejectedValue(new Error("unavailable"));
    expect(await readPersonConsentMailStatus(broken.db, "tenant-a", "minor")).toEqual({kind:"unavailable"});
    expect(await readPersonConsentMailStatus(fixture(null).db, "", "minor")).toEqual({kind:"unavailable"});
  });
  it("does not invent a missing time and preserves unconfirmed additional attempts", async () => {
    const result = await readPersonConsentMailStatus(fixture({sentAt:null},true).db, "tenant-a", "minor");
    expect(result).toEqual({kind:"sent",sentAt:null,uncertain:true});
    const html = renderToStaticMarkup(<PersonConsentMailStatus status={result}/>);
    expect(html).toContain("Zeitpunkt nicht erfasst");
    expect(html).toContain("Weitere Versandversuche nicht bestätigt");
  });
});
