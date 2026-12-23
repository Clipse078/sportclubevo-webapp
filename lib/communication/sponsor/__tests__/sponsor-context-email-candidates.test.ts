import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectKnownEmailCandidates, normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";
import { resolveSponsorContextEmailCandidates } from "@/lib/communication/sponsor/sponsor-context-email-candidates";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  sponsor: vi.fn(),
  contacts: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    sponsorOrganisation: { findFirst: mocks.sponsor },
    sponsorContact: { findMany: mocks.contacts },
  },
}));
vi.mock("@/lib/sponsoring/sponsor-authorization", () => ({
  requireSponsorAudienceSelect: mocks.authorize,
}));

const actor = { tenantId: "club-a", tenantKey: "a", userId: "user-a", sponsorOrganisationId: "sponsor-a" };
const sponsor = {
  id: "sponsor-a", status: "ACTIVE", name: "Example GmbH",
  companyEmail: " Info@Example.com ", invoiceEmail: "INFO@example.com",
};
const contact = (id: string, email: string | null, optOut = false) => ({
  id, firstName: "Contact", lastName: id, email, personId: null,
  communicationPreferences: optOut ? [{ id: "pref-1" }] : [],
});

describe("shared known email candidates", () => {
  it("retains all origins but normalizes the address only once", () => {
    expect(collectKnownEmailCandidates([
      { email: " INFO@example.com ", source: "company" },
      { email: "info@EXAMPLE.COM", source: "billing" },
      { email: "person@example.com", source: "contact" },
      { email: "not-email", source: "invalid" },
      { email: null, source: "empty" },
    ])).toEqual([
      { email: "info@example.com", sources: ["company", "billing"] },
      { email: "person@example.com", sources: ["contact"] },
    ]);
  });

  it.each([undefined, null, "", "  ", "no-address", "A <a@example.com>", "a@example.com,b@example.com", "a".repeat(320) + "@example.com"])(
    "rejects an unavailable or non-single address", (value) => {
      expect(normalizeCommunicationRecipientEmail(value)).toBeNull();
    },
  );
});

describe("sponsor context adapter (read only, not send authorization)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.authorize.mockResolvedValue({ canManageSponsorData: false });
    mocks.sponsor.mockResolvedValue(sponsor);
    mocks.contacts.mockResolvedValue([]);
  });

  it("uses existing sponsor authorization before reading any data", async () => {
    mocks.authorize.mockRejectedValue(new Error("SPONSOR_AUDIENCE_SELECT_DENIED"));
    await expect(resolveSponsorContextEmailCandidates(actor)).rejects.toThrow("SPONSOR_AUDIENCE_SELECT_DENIED");
    expect(mocks.sponsor).not.toHaveBeenCalled();
    expect(mocks.contacts).not.toHaveBeenCalled();
  });

  it("rejects a nonexistent or other-tenant sponsor", async () => {
    mocks.sponsor.mockResolvedValueOnce(null);
    await expect(resolveSponsorContextEmailCandidates(actor)).rejects.toMatchObject({ code: "TARGET_NOT_FOUND" });
    expect(mocks.sponsor).toHaveBeenCalledWith({
      where: { tenantId: actor.tenantId, id: actor.sponsorOrganisationId },
      select: { id: true, status: true, name: true, companyEmail: true, invoiceEmail: true },
    });
    expect(mocks.contacts).not.toHaveBeenCalled();
  });

  it("keeps archived sponsors out of new recipient choices and leaves history separate", async () => {
    mocks.sponsor.mockResolvedValueOnce({ ...sponsor, status: "INACTIVE" });
    expect(await resolveSponsorContextEmailCandidates(actor)).toEqual({
      status: "INACTIVE", recipients: [], nextContactCursor: null, canManageSponsorData: false,
    });
    expect(mocks.contacts).not.toHaveBeenCalled();
  });

  it("selects only active, tenant-owned contacts and preserves source opt-out evidence across duplicates", async () => {
    mocks.contacts.mockResolvedValueOnce([
      contact("c1", "info@example.com", true),
      contact("c2", "CONTACT@example.com"),
      contact("c3", null),
      contact("c4", "invalid"),
    ]);
    const result = await resolveSponsorContextEmailCandidates(actor);
    expect(mocks.authorize).toHaveBeenCalledWith({ tenantId: actor.tenantId, tenantKey: actor.tenantKey, userId: actor.userId });
    expect(mocks.contacts).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        tenantId: actor.tenantId, sponsorOrganisationId: actor.sponsorOrganisationId,
        sponsorOrganisation: { tenantId: actor.tenantId, status: "ACTIVE" },
        isActive: true,
        OR: [{ personId: null }, { person: { is: { tenantId: actor.tenantId, isActive: true } } }],
      },
      select: expect.objectContaining({
        communicationPreferences: {
          where: { tenantId: actor.tenantId, category: "SPONSOR_COMMERCIAL", channel: "EMAIL", explicitState: "DISABLED" },
          select: { id: true }, take: 1,
        },
      }),
    }));
    expect(result).toEqual({
      status: "ACTIVE",
      recipients: [
        { email: "info@example.com", sources: [
          { kind: "COMPANY", label: "Firmen-E-Mail" },
          { kind: "BILLING", label: "Rechnungs-E-Mail" },
          { kind: "CONTACT", label: "Contact c1", contactId: "c1", linkedPerson:false, commercialEmailOptOut: true },
        ] },
        { email: "contact@example.com", sources: [
          { kind: "CONTACT", label: "Contact c2", contactId: "c2", linkedPerson:false, commercialEmailOptOut: false },
        ] },
      ],
      nextContactCursor: null,
      canManageSponsorData: false,
    });
    expect(result).not.toHaveProperty("canSend");
  });

  it("bounds large sponsor contact sets and returns an explicit continuation", async () => {
    mocks.authorize.mockResolvedValueOnce({ canManageSponsorData: true });
    mocks.contacts.mockResolvedValueOnce(Array.from({ length: 101 }, (_, i) =>
      contact(String(i).padStart(3, "0"), `c${i}@example.com`),
    ));
    const first = await resolveSponsorContextEmailCandidates(actor);
    expect(first.recipients).toHaveLength(101); // 100 contacts + one deduplicated company/billing email
    expect(first.nextContactCursor).toBe("099");
    expect(mocks.contacts).toHaveBeenCalledWith(expect.objectContaining({
      orderBy: { id: "asc" }, take: 101,
    }));
    mocks.contacts.mockResolvedValueOnce([contact("100", "c100@example.com")]);
    const second = await resolveSponsorContextEmailCandidates({ ...actor, afterContactId: first.nextContactCursor! });
    expect(mocks.contacts).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tenantId: actor.tenantId, isActive: true, id: { gt: "099" } }),
    }));
    expect(second.nextContactCursor).toBeNull();
    expect(second.recipients.map((recipient) => recipient.email)).toEqual(["info@example.com", "c100@example.com"]);
  });
});
