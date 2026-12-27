import { beforeEach, expect, it, vi } from "vitest";

const query = vi.hoisted(() => ({
  user: vi.fn(),
  person: vi.fn(),
  safeguardingPolicy: vi.fn(),
  guardian: vi.fn(),
  externalContact: vi.fn(),
  sponsor: vi.fn(),
  snapshots: vi.fn(),
  createAttempts: vi.fn(),
  attempts: vi.fn(),
  claim: vi.fn(),
  updateAttempt: vi.fn(),
  transport: vi.fn(),
  brand: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    user: { findFirst: query.user },
    person: { findFirst: query.person },
    tenantCommunicationSafeguardingPolicy: { findUnique: query.safeguardingPolicy },
    guardianRelationship: { findMany: query.guardian },
    communicationExternalContact: { findFirst: query.externalContact },
    sponsorContact: { findFirst: query.sponsor },
    platformCommunicationRecipientSnapshot: { findMany: query.snapshots },
    platformCommunicationEmailDeliveryAttempt: {
      createMany: query.createAttempts,
      findMany: query.attempts,
      updateMany: query.claim,
      update: query.updateAttempt,
    },
  },
}));

vi.mock("@/lib/email/outbound-email-transport", () => ({
  sendOutboundEmail: query.transport,
  OutboundEmailTransportError: class extends Error {},
}));
vi.mock("@/lib/email/load-email-brand", () => ({ loadEmailBrand: query.brand }));
vi.mock("@/lib/communication/sender-identity/delivery-email-sender-service", () => ({ resolveDeliveryEmailSender: vi.fn() }));
vi.mock("@/lib/communication/platform-email/email-rendering-service", () => ({ renderPlatformCommunicationEmail: vi.fn() }));
vi.mock("@/lib/communication/attachment-service", () => ({ loadPlatformCommunicationAttachmentsForDelivery: vi.fn() }));
vi.mock("@/lib/communication/personal-signature/personal-signature-freeze", () => ({ parsePersonalSignatureFreezeJson: vi.fn() }));
vi.mock("@/lib/communication/personal-signature/signature-email-delivery", () => ({
  loadSignatureCidMailAttachments: vi.fn(),
  renderEmailBodyHtmlFromFreeze: vi.fn(),
  splitPersonalisedBodyUsingFreeze: vi.fn(),
}));
vi.mock("@/lib/communication/platform-email/email-readiness-service", () => ({
  evaluatePlatformEmailReadiness: async () => ({ ready: true }),
}));
vi.mock("@/lib/communication/team/platform-communication-audit", () => ({ recordPlatformCommunicationAudit: vi.fn() }));

import { EXTERNAL_EMAIL_DELIVERY_CANDIDATE } from "../delivery-capability";
import {
  defaultCampaignOrchestrationMeta,
  schedulingIntentFromPublicationSchedule,
} from "@/lib/communication/campaign/campaign-orchestration-meta";
import { processPendingPlatformCommunicationEmailDeliveries } from "../platform-email-delivery-processor";
import { enqueuePlatformCommunicationEmailDeliveries } from "../platform-email-dispatch-service";
import { resolveRecipientSnapshotEmailEligibility } from "../recipient-email-eligibility";

type EligibilityInput = Parameters<typeof resolveRecipientSnapshotEmailEligibility>[0];
const adult = {
  tenantId: "fictional-club",
  recipientKind: "INTERNAL_IN_APP",
  subjectPersonId: "fictional-adult",
  deliveryUserId: "fictional-account",
  externalSnapshotJson: null,
  viaGuardianSubstitution: false,
  subjectMinorAtDispatch: false,
} satisfies EligibilityInput["snapshot"];
const defaults = { tenantId: adult.tenantId, emailChannelEnabled: true, category: "CLUB_INFORMATION" } as const;
const commercial = { ...defaults, category: "SPONSOR_COMMERCIAL" } as const;
const externalSnapshotJson = { deliveryCapability: EXTERNAL_EMAIL_DELIVERY_CANDIDATE, email: "partner@example.invalid" };

beforeEach(() => {
  vi.resetAllMocks();
  query.person.mockResolvedValue({ dateOfBirth: new Date("1989-06-12T00:00:00Z"), userId: adult.deliveryUserId, email: null });
  query.safeguardingPolicy.mockResolvedValue(null);
});

function linkedUser(explicitState?: "ENABLED" | "DISABLED") {
  return {
    email: "Familie@example.invalid",
    communicationPreferences: explicitState ? [{ explicitState }] : [],
  };
}

it("rechecks current consent when a previously eligible candidate reaches delivery", async () => {
  query.user.mockResolvedValueOnce(linkedUser("ENABLED")).mockResolvedValueOnce(linkedUser("DISABLED"));
  expect(await resolveRecipientSnapshotEmailEligibility({ ...commercial, snapshot: adult })).toMatchObject({
    eligible: true, email: "familie@example.invalid",
  });
  expect(await resolveRecipientSnapshotEmailEligibility({ ...commercial, snapshot: adult })).toMatchObject({
    eligible: false, email: null, skipReason: "PREFERENCE_EXPLICITLY_DISABLED",
  });
  expect(query.user).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: adult.deliveryUserId, isActive: true, tenantMemberships: { some: { tenantId: adult.tenantId, isActive: true, tenant: { status: "ACTIVE" } } } },
    select: expect.objectContaining({
      communicationPreferences: expect.objectContaining({
        where: { tenantId: adult.tenantId, category: "SPONSOR_COMMERCIAL", channel: "EMAIL" },
      }),
    }),
  }));
});

it("skips a queued attempt after withdrawal before rendering or reaching the transport", async () => {
  const recipientSnapshot = { ...adult, id: "fictional-snapshot" };
  const communicationId = "fictional-campaign";
  query.snapshots.mockResolvedValue([recipientSnapshot]);
  query.user.mockResolvedValue(linkedUser("ENABLED"));
  expect(await enqueuePlatformCommunicationEmailDeliveries({
    tenantId: adult.tenantId, communicationId, category: defaults.category,
    channelIntent: { inApp: false, push: false, email: true },
  })).toEqual({ examined: 1, queued: 1, skipped: 0 });
  const data = query.createAttempts.mock.calls[0]?.[0]?.data[0];
  expect(data.status).toBe("PENDING");

  query.user.mockResolvedValue(linkedUser("DISABLED"));
  query.claim.mockResolvedValue({ count: 1 });
  const orchestrationMetaJson = {
    ...defaultCampaignOrchestrationMeta(),
    purpose: "CLUB_INFORMATION",
    scheduling: schedulingIntentFromPublicationSchedule({
      scheduledAt: new Date("2026-12-26T09:00:00Z"), timezone: "Europe/Zurich",
    }),
  };
  query.attempts.mockResolvedValue([{
    ...data, id: "fictional-attempt", attemptCount: 0, recipientSnapshot,
    communication: {
      kind: "CAMPAIGN",
      audienceSpecJson: { composition: "UNION", components: [{ explicit: { includePersonIds: [adult.subjectPersonId] } }] },
      orchestrationMetaJson,
    },
  }]);
  expect(await processPendingPlatformCommunicationEmailDeliveries()).toMatchObject({
    claimed: 1, skipped: 1, failed: 0, sent: 0,
  });
  expect(query.updateAttempt).toHaveBeenCalledWith({
    where: { id: "fictional-attempt" },
    data: { status: "SKIPPED", failureCode: "PREFERENCE_EXPLICITLY_DISABLED" },
  });
  expect(query.brand).not.toHaveBeenCalled();
  expect(query.transport).not.toHaveBeenCalled();
});

it("blocks a queued advertising attempt before looking up identities or reaching transport", async () => {
  query.claim.mockResolvedValue({ count: 1 });
  query.attempts.mockResolvedValue([{
    id: "blocked-attempt", tenantId: adult.tenantId, attemptCount: 0, status: "PENDING",
    recipientSnapshot: adult,
    communication: {
      kind: "CAMPAIGN",
      orchestrationMetaJson: { purpose: "CLUB_INFORMATION" },
      audienceSpecJson: { composition: "UNION", components: [
        { structural: { teamIds: ["fictional-team"] } },
        { sponsor: { sponsorContactIds: ["fictional-partner"] } },
      ] },
    },
  }]);
  expect(await processPendingPlatformCommunicationEmailDeliveries()).toMatchObject({ skipped: 1, sent: 0 });
  expect(query.updateAttempt).toHaveBeenCalledWith({
    where: { id: "blocked-attempt" },
    data: { status: "SKIPPED", failureCode: "PARTNER_ADVERTISING_BLOCKED" },
  });
  expect(query.user).not.toHaveBeenCalled();
  expect(query.brand).not.toHaveBeenCalled();
  expect(query.transport).not.toHaveBeenCalled();
});

it("applies one guardian account's withdrawal to both children using the shared family address", async () => {
  query.user.mockResolvedValue(linkedUser("DISABLED"));
  for (const subjectPersonId of ["fictional-child-one", "fictional-child-two"]) {
    const snapshot = { ...adult, subjectPersonId, subjectMinorAtDispatch: true, viaGuardianSubstitution: true };
    expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot })).toMatchObject({
      eligible: false, email: null, skipReason: "PREFERENCE_EXPLICITLY_DISABLED",
    });
  }
  expect(query.person).not.toHaveBeenCalled();
});

it("does not borrow consent from another account sharing the same address", async () => {
  query.user.mockResolvedValueOnce(linkedUser("ENABLED")).mockResolvedValueOnce(linkedUser());
  expect((await resolveRecipientSnapshotEmailEligibility({ ...commercial, snapshot: adult })).eligible).toBe(true);
  const snapshot = { ...adult, subjectPersonId: "fictional-other-adult", deliveryUserId: "fictional-other-account" };
  expect(await resolveRecipientSnapshotEmailEligibility({ ...commercial, snapshot })).toMatchObject({
    eligible: false, email: null, skipReason: "CONSENT_REQUIRED",
  });
});

it("blocks advertising with an unknown or minor birth date even if the snapshot marks it as adult", async () => {
  query.user.mockResolvedValue(linkedUser("ENABLED"));
  query.person.mockResolvedValueOnce({ dateOfBirth: null })
    .mockResolvedValueOnce({ dateOfBirth: new Date() });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    expect(await resolveRecipientSnapshotEmailEligibility({ ...commercial, snapshot: adult }))
      .toMatchObject({ eligible: false, skipReason: "SAFEGUARDING_BLOCKED" });
  }
  expect(query.person).toHaveBeenCalledWith({
    where: { id: adult.subjectPersonId, tenantId: adult.tenantId, userId: adult.deliveryUserId, isActive: true },
    select: { dateOfBirth: true, email: true, userId: true },
  });
});

it.each([
  { subjectMinorAtDispatch: true },
  { subjectMinorAtDispatch: null },
  { viaGuardianSubstitution: true },
  { subjectPersonId: null },
])("requires a known adult and their own account before advertising eligibility", async (overrides) => {
  expect(await resolveRecipientSnapshotEmailEligibility({ ...commercial, snapshot: { ...adult, ...overrides } }))
    .toMatchObject({ eligible: false, skipReason: "SAFEGUARDING_BLOCKED" });
  expect(query.user).not.toHaveBeenCalled();
});

it.each(["EXTERNAL_COMMUNICATION_CONTACT", "INTERNAL_PERSON_NO_CHANNEL"] as const)(
  "requires a consent identity instead of treating a bare address as advertising consent",
  async (recipientKind) => {
    const snapshot = { ...adult, recipientKind, deliveryUserId: null, externalSnapshotJson };
    expect(await resolveRecipientSnapshotEmailEligibility({ ...commercial, snapshot }))
      .toMatchObject({ eligible: false, skipReason: "CONSENT_REQUIRED" });
    expect(query.person).not.toHaveBeenCalled();
    expect(query.user).not.toHaveBeenCalled();
  },
);

it("keeps a real sponsor-contact record on the sponsor consent path regardless of caller category", async () => {
  query.sponsor.mockResolvedValue({
    email: "partner@example.invalid",
    communicationPreferences: [{ explicitState: "DISABLED" }],
  });
  const snapshot = {
    ...adult,
    recipientKind: "EXTERNAL_SPONSOR_CONTACT" as const,
    sponsorContactId: "fictional-partner",
    externalSnapshotJson,
  };
  expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot }))
    .toMatchObject({ eligible: false, skipReason: "PREFERENCE_EXPLICITLY_DISABLED" });
});

it("never falls back to a person email after the delivery account expires", async () => {
  query.user.mockResolvedValue(null);
  expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot: adult }))
    .toMatchObject({ eligible: false, skipReason: "MISSING_EMAIL" });
  expect(query.person).not.toHaveBeenCalled();
});

it("does not redirect opted-in advertising to an address outside the delivery account", async () => {
  query.user.mockResolvedValue({ ...linkedUser("ENABLED"), email: null });
  expect(await resolveRecipientSnapshotEmailEligibility({ ...commercial, snapshot: adult }))
    .toMatchObject({ eligible: false, skipReason: "MISSING_EMAIL" });
  expect(query.person).not.toHaveBeenCalled();
});

it("rejects a snapshot from another tenant before reading any preference", async () => {
  expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot: { ...adult, tenantId: "other-club" } }))
    .toMatchObject({ eligible: false, skipReason: "TENANT_MISMATCH" });
  expect(query.user).not.toHaveBeenCalled();
});

const guardianSnapshot = {
  ...adult, subjectPersonId: "fictional-child", guardianPersonId: "fictional-guardian",
  subjectMinorAtDispatch: true, viaGuardianSubstitution: true,
};
const relationship = {
  id: "fictional-relationship", guardianPersonId: guardianSnapshot.guardianPersonId,
  isPrimary: true, guardianPerson: { userId: adult.deliveryUserId },
};

it("rechecks current guardian authority without reading the child's email", async () => {
  query.user.mockResolvedValue(linkedUser());
  query.person.mockResolvedValue({ dateOfBirth: new Date(Date.now() - 10 * 365 * 86400000), userId: null });
  query.guardian.mockResolvedValueOnce([relationship]).mockResolvedValueOnce([]);
  expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot: guardianSnapshot }))
    .toMatchObject({ eligible: true, email: "familie@example.invalid" });
  expect(query.person).toHaveBeenCalledWith({
    where: { tenantId: adult.tenantId, id: guardianSnapshot.subjectPersonId, isActive: true },
    select: { dateOfBirth: true, userId: true, email: false },
  });
  expect(query.guardian).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      tenantId: adult.tenantId, childPersonId: guardianSnapshot.subjectPersonId,
      childPerson: { tenantId: adult.tenantId, isActive: true },
      guardianPerson: {
        tenantId: adult.tenantId, isActive: true,
        user: { isActive: true, tenantMemberships: { some: { tenantId: adult.tenantId, isActive: true, tenant: { status: "ACTIVE" } } } },
      },
    },
  }));
  expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot: guardianSnapshot }))
    .toMatchObject({ eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" });
});

it("does not turn a different guardian or newly adult subject into the frozen recipient", async () => {
  query.user.mockResolvedValue(linkedUser());
  query.person.mockResolvedValueOnce({ dateOfBirth: new Date(), userId: null })
    .mockResolvedValueOnce({ dateOfBirth: new Date("1980-01-01"), userId: null });
  query.guardian.mockResolvedValue([{ ...relationship, guardianPersonId: "other-guardian" }]);
  for (let i = 0; i < 2; i++) {
    expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot: guardianSnapshot }))
      .toMatchObject({ eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" });
  }
});

it("rejects direct delivery after an account relink or stricter minor policy", async () => {
  query.user.mockResolvedValue(linkedUser());
  query.person.mockResolvedValueOnce(null).mockResolvedValueOnce({ dateOfBirth: new Date(), userId: adult.deliveryUserId });
  for (let i = 0; i < 2; i++) {
    expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot: adult }))
      .toMatchObject({ eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" });
  }
});

it("allows email fallback only to the current linked subject", async () => {
  query.user.mockResolvedValue({ ...linkedUser(), email: null });
  query.person.mockResolvedValue({ dateOfBirth: new Date("1980-01-01"), userId: adult.deliveryUserId, email: "profile@example.invalid" });
  expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot: adult }))
    .toMatchObject({ eligible: true, email: "profile@example.invalid" });
  query.person.mockResolvedValue(null);
  expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot: adult }))
    .toMatchObject({ eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" });
});

it("does not repurpose a bare person address into a delivery channel", async () => {
  expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot: { ...adult, recipientKind: "INTERNAL_PERSON_NO_CHANNEL" } }))
    .toMatchObject({ eligible: false, email: null, skipReason: "INTERNAL_NO_CHANNEL" });
  expect(query.person).not.toHaveBeenCalled();
});

it("rechecks external contact identity and never redirects a queued address", async () => {
  const snapshot = {
    ...adult, subjectPersonId: null, deliveryUserId: null,
    recipientKind: "EXTERNAL_COMMUNICATION_CONTACT" as const,
    communicationExternalContactId: "fictional-external", externalSnapshotJson,
  };
  query.externalContact.mockResolvedValueOnce({ emailNormalized: externalSnapshotJson.email })
    .mockResolvedValueOnce({ emailNormalized: "changed@example.invalid" })
    .mockResolvedValueOnce(null);
  expect((await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot })).eligible).toBe(true);
  for (let i = 0; i < 2; i++) {
    expect(await resolveRecipientSnapshotEmailEligibility({ ...defaults, snapshot }))
      .toMatchObject({ eligible: false, email: null, skipReason: "EXTERNAL_NOT_CANDIDATE" });
  }
  expect(query.externalContact).toHaveBeenCalledWith({
    where: { id: "fictional-external", tenantId: adult.tenantId, status: "ACTIVE", tenant: { status: "ACTIVE" } },
    select: { emailNormalized: true },
  });
  expect(query.user).not.toHaveBeenCalled();
});
