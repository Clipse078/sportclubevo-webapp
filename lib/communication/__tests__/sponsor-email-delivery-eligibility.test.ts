import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveRecipientSnapshotEmailEligibility } from "@/lib/communication/platform-email/recipient-email-eligibility";
import { EXTERNAL_EMAIL_DELIVERY_CANDIDATE } from "@/lib/communication/platform-email/delivery-capability";

const mocks = vi.hoisted(() => ({ findFirst: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { sponsorContact: mocks } }));

const snapshot = {
  tenantId: "club-a",
  recipientKind: "EXTERNAL_SPONSOR_CONTACT" as const,
  subjectPersonId: null,
  sponsorContactId: "contact-1",
  deliveryUserId: null,
  externalSnapshotJson: {
    email: "Partner@Example.com",
    deliveryCapability: EXTERNAL_EMAIL_DELIVERY_CANDIDATE,
  },
};

const input = {
  tenantId: "club-a",
  emailChannelEnabled: true,
  category: "CLUB_OPERATIONAL" as const,
  snapshot,
};

describe("sponsor email eligibility at enqueue and delivery", () => {
  beforeEach(() => {
    mocks.findFirst.mockReset();
  });

  it("uses one current active tenant-scoped contact and commercial consent lookup", async () => {
    mocks.findFirst.mockResolvedValue({
      email: "partner@example.com",
      communicationPreferences: [{ explicitState: "ENABLED" }],
    });
    expect(await resolveRecipientSnapshotEmailEligibility(input)).toEqual({
      eligible: true, email: "partner@example.com", skipReason: null,
    });
    expect(mocks.findFirst).toHaveBeenCalledExactlyOnceWith({
      where: {
        id: "contact-1", tenantId: "club-a", isActive: true, tenant: { status: "ACTIVE" }, personId: null,
        sponsorOrganisation: { tenantId: "club-a", status: "ACTIVE" },
      },
      select: {
        email: true,
        communicationPreferences: {
          where: { tenantId: "club-a", category: "SPONSOR_COMMERCIAL", channel: "EMAIL" },
          select: { explicitState: true }, take: 1,
        },
      },
    });
  });

  it.each([
    [[], "CONSENT_REQUIRED"],
    [[{ explicitState: "DISABLED" }], "PREFERENCE_EXPLICITLY_DISABLED"],
  ] as const)("does not infer consent from snapshot or operational category (%j)", async (communicationPreferences, skipReason) => {
    mocks.findFirst.mockResolvedValue({ email: "partner@example.com", communicationPreferences });
    expect(await resolveRecipientSnapshotEmailEligibility(input)).toEqual({
      eligible: false, email: null, skipReason,
    });
  });

  it.each([
    null, // includes missing, inactive, linked-person and foreign contacts excluded by where
    { email: "changed@example.com", communicationPreferences: [{ explicitState: "ENABLED" }] },
    { email: null, communicationPreferences: [{ explicitState: "ENABLED" }] },
  ])("never redirects queued messages or delivers on a stale identity (%j)", async (contact) => {
    mocks.findFirst.mockResolvedValue(contact);
    expect(await resolveRecipientSnapshotEmailEligibility(input)).toEqual({
      eligible: false, email: null, skipReason: "EXTERNAL_NOT_CANDIDATE",
    });
  });

  it.each([null, "", "  "])("rejects unknown contact IDs before any lookup (%j)", async (sponsorContactId) => {
    expect(await resolveRecipientSnapshotEmailEligibility({
      ...input, snapshot: { ...snapshot, sponsorContactId },
    })).toEqual({ eligible: false, email: null, skipReason: "EXTERNAL_NOT_CANDIDATE" });
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("rejects altered tenant, invalid address and disabled channel before lookup", async () => {
    const attempts = [
      resolveRecipientSnapshotEmailEligibility({ ...input, tenantId: "club-b" }),
      resolveRecipientSnapshotEmailEligibility({
        ...input, snapshot: { ...snapshot, externalSnapshotJson: { ...snapshot.externalSnapshotJson, email: "a@example.com,b@example.com" } },
      }),
      resolveRecipientSnapshotEmailEligibility({ ...input, emailChannelEnabled: false }),
      resolveRecipientSnapshotEmailEligibility({
        ...input, snapshot: { ...snapshot, externalSnapshotJson: { ...snapshot.externalSnapshotJson, deliveryCapability: "EMAIL_SKIPPED_NOT_READY" } },
      }),
    ];
    expect((await Promise.all(attempts)).map((result) => result.skipReason)).toEqual([
      "TENANT_MISMATCH", "MISSING_EMAIL", "EMAIL_CHANNEL_DISABLED", "EXTERNAL_NOT_CANDIDATE",
    ]);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("rechecks consent each time instead of caching eligibility", async () => {
    mocks.findFirst.mockResolvedValueOnce({ email: "partner@example.com", communicationPreferences: [{ explicitState: "ENABLED" }] })
      .mockResolvedValueOnce({ email: "partner@example.com", communicationPreferences: [{ explicitState: "DISABLED" }] });
    expect((await resolveRecipientSnapshotEmailEligibility(input)).eligible).toBe(true);
    expect((await resolveRecipientSnapshotEmailEligibility(input)).skipReason).toBe("PREFERENCE_EXPLICITLY_DISABLED");
    expect(mocks.findFirst).toHaveBeenCalledTimes(2);
  });
});
