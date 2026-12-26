import { prisma } from "@/lib/db/prisma";
import type { PlatformCommunicationRecipientKind } from "@prisma/client";
import type { CommunicationPreferenceCategory } from "@/lib/communication/platform/preference-categories";
import { evaluateCommunicationDeliveryPreference } from "@/lib/communication/preferences/evaluate-communication-delivery-preference";
import {
  EXTERNAL_EMAIL_DELIVERY_CANDIDATE,
  type ExternalSnapshotDeliveryCapability,
} from "@/lib/communication/platform-email/delivery-capability";
import { isEligibleEmailAddress, normalizeEmailAddress } from "@/lib/communication/platform-email/email-address";
import { isPersonMinorUnderTenantPolicy } from "@/lib/communication/platform/safeguarding/subject-age-policy";
import { loadTenantCommunicationSafeguardingPolicy } from "@/lib/communication/platform/safeguarding/tenant-safeguarding-policy";

export type RecipientEmailEligibilitySkipReason =
  | "EMAIL_CHANNEL_DISABLED"
  | "PREFERENCE_SEAM_BLOCKED"
  | "PREFERENCE_EXPLICITLY_DISABLED"
  | "CONSENT_REQUIRED"
  | "SAFEGUARDING_BLOCKED"
  | "MISSING_EMAIL"
  | "INVALID_EMAIL"
  | "EXTERNAL_NOT_CANDIDATE"
  | "INTERNAL_NO_CHANNEL"
  | "TENANT_MISMATCH";

export type RecipientEmailEligibility = {
  eligible: boolean;
  email: string | null;
  skipReason: RecipientEmailEligibilitySkipReason | null;
};

type SnapshotShape = {
  tenantId: string;
  recipientKind: PlatformCommunicationRecipientKind;
  subjectPersonId: string | null;
  sponsorContactId?: string | null;
  communicationExternalContactId?: string | null;
  deliveryUserId: string | null;
  externalSnapshotJson: unknown;
  viaGuardianSubstitution?: boolean;
  subjectMinorAtDispatch?: boolean | null;
};

function preferenceSkipReasonFromEvaluation(reason: string): RecipientEmailEligibilitySkipReason {
  if (reason === "CONSENT_REQUIRED") return "CONSENT_REQUIRED";
  if (reason === "EXPLICITLY_DISABLED") return "PREFERENCE_EXPLICITLY_DISABLED";
  return "PREFERENCE_SEAM_BLOCKED";
}

function externalCapability(
  json: unknown,
): ExternalSnapshotDeliveryCapability | null {
  if (!json || typeof json !== "object") return null;
  const capability = (json as { deliveryCapability?: unknown }).deliveryCapability;
  return typeof capability === "string"
    ? (capability as ExternalSnapshotDeliveryCapability)
    : null;
}

export async function resolveRecipientSnapshotEmailEligibility(input: {
  tenantId: string;
  snapshot: SnapshotShape;
  emailChannelEnabled: boolean;
  category?: CommunicationPreferenceCategory;
}): Promise<RecipientEmailEligibility> {
  if (input.snapshot.tenantId !== input.tenantId) {
    return { eligible: false, email: null, skipReason: "TENANT_MISMATCH" };
  }

  if (!input.emailChannelEnabled) {
    return { eligible: false, email: null, skipReason: "EMAIL_CHANNEL_DISABLED" };
  }

  const emailCategory =
    input.snapshot.recipientKind === "EXTERNAL_SPONSOR_CONTACT"
      ? "SPONSOR_COMMERCIAL"
      : input.snapshot.recipientKind === "EXTERNAL_COMMUNICATION_CONTACT"
        ? (input.category ?? "CLUB_OPERATIONAL")
        : (input.category ?? "CLUB_INFORMATION");
  const subjectPersonId = input.snapshot.subjectPersonId?.trim() ?? "";

  if (emailCategory === "SPONSOR_COMMERCIAL" && input.snapshot.recipientKind !== "EXTERNAL_SPONSOR_CONTACT") {
    if (input.snapshot.recipientKind !== "INTERNAL_IN_APP") {
      return { eligible: false, email: null, skipReason: "CONSENT_REQUIRED" };
    }
    if (
      !subjectPersonId ||
      input.snapshot.subjectMinorAtDispatch !== false ||
      input.snapshot.viaGuardianSubstitution !== false
    ) {
      return { eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" };
    }
  }

  if (input.snapshot.recipientKind === "INTERNAL_PERSON_NO_CHANNEL") {
    if (!subjectPersonId) {
      return { eligible: false, email: null, skipReason: "INTERNAL_NO_CHANNEL" };
    }
    const person = await prisma.person.findFirst({
      where: { id: subjectPersonId, tenantId: input.tenantId },
      select: { email: true },
    });
    const email = normalizeEmailAddress(person?.email);
    if (!email) {
      return { eligible: false, email: null, skipReason: "MISSING_EMAIL" };
    }
    if (!isEligibleEmailAddress(email)) {
      return { eligible: false, email: null, skipReason: "INVALID_EMAIL" };
    }
    return { eligible: true, email, skipReason: null };
  }

  if (input.snapshot.recipientKind === "EXTERNAL_COMMUNICATION_CONTACT") {
    const capability = externalCapability(input.snapshot.externalSnapshotJson);
    if (capability !== EXTERNAL_EMAIL_DELIVERY_CANDIDATE) {
      return { eligible: false, email: null, skipReason: "EXTERNAL_NOT_CANDIDATE" };
    }
    const rawEmail =
      input.snapshot.externalSnapshotJson &&
      typeof input.snapshot.externalSnapshotJson === "object"
        ? (input.snapshot.externalSnapshotJson as { email?: unknown }).email
        : null;
    const email = normalizeEmailAddress(typeof rawEmail === "string" ? rawEmail : null);
    if (!email) {
      return { eligible: false, email: null, skipReason: "MISSING_EMAIL" };
    }
    if (!isEligibleEmailAddress(email)) {
      return { eligible: false, email: null, skipReason: "INVALID_EMAIL" };
    }
    return { eligible: true, email, skipReason: null };
  }

  if (input.snapshot.recipientKind === "EXTERNAL_SPONSOR_CONTACT") {
    const sponsorContactId = input.snapshot.sponsorContactId?.trim();
    // A snapshot is not an authorization or consent record. Resolve the
    // active external identity and current email preference at delivery time.
    // Linked persons must use the canonical person/guardian delivery path.
    if (!sponsorContactId ||
        externalCapability(input.snapshot.externalSnapshotJson) !== EXTERNAL_EMAIL_DELIVERY_CANDIDATE) {
      return { eligible: false, email: null, skipReason: "EXTERNAL_NOT_CANDIDATE" };
    }
    const rawEmail =
      input.snapshot.externalSnapshotJson &&
      typeof input.snapshot.externalSnapshotJson === "object"
        ? (input.snapshot.externalSnapshotJson as { email?: unknown }).email
        : null;
    const email = normalizeEmailAddress(typeof rawEmail === "string" ? rawEmail : null);
    if (!email) {
      return { eligible: false, email: null, skipReason: "MISSING_EMAIL" };
    }
    const contact = await prisma.sponsorContact.findFirst({
      where: {
        id: sponsorContactId,
        tenantId: input.tenantId,
        isActive: true,
        personId: null,
        sponsorOrganisation: { tenantId: input.tenantId, status: "ACTIVE" },
      },
      select: {
        email: true,
        communicationPreferences: {
          where: { tenantId: input.tenantId, category: "SPONSOR_COMMERCIAL", channel: "EMAIL" },
          select: { explicitState: true },
          take: 1,
        },
      },
    });
    // Do not silently redirect a queued message to a changed address.
    if (!contact || normalizeEmailAddress(contact.email) !== email) {
      return { eligible: false, email: null, skipReason: "EXTERNAL_NOT_CANDIDATE" };
    }
    const preference = evaluateCommunicationDeliveryPreference({
      identity: { kind: "SPONSOR_CONTACT", tenantId: input.tenantId, sponsorContactId },
      // A caller cannot downgrade a commercial recipient's consent requirement.
      category: "SPONSOR_COMMERCIAL",
      channel: "EMAIL",
      explicitState: contact.communicationPreferences[0]?.explicitState ?? null,
    });
    if (!preference.allowed) {
      return {
        eligible: false,
        email: null,
        skipReason: preferenceSkipReasonFromEvaluation(preference.reason),
      };
    }
    return { eligible: true, email, skipReason: null };
  }

  const deliveryUserId = input.snapshot.deliveryUserId?.trim();
  if (!deliveryUserId) {
    return { eligible: false, email: null, skipReason: "MISSING_EMAIL" };
  }

  const user = await prisma.user.findFirst({
    where: { id: deliveryUserId, tenantId: input.tenantId, isActive: true },
    select: {
      email: true,
      communicationPreferences: {
        where: { tenantId: input.tenantId, category: emailCategory, channel: "EMAIL" },
        select: { explicitState: true },
        take: 1,
      },
    },
  });
  if (!user) return { eligible: false, email: null, skipReason: "MISSING_EMAIL" };

  const preference = evaluateCommunicationDeliveryPreference({
    identity: { kind: "USER", tenantId: input.tenantId, userId: deliveryUserId },
    category: emailCategory,
    channel: "EMAIL",
    explicitState: user.communicationPreferences[0]?.explicitState ?? null,
  });
  if (!preference.allowed) {
    return {
      eligible: false,
      email: null,
      skipReason: preferenceSkipReasonFromEvaluation(preference.reason),
    };
  }

  let email = normalizeEmailAddress(user.email);
  if (
    !email &&
    emailCategory !== "SPONSOR_COMMERCIAL" &&
    subjectPersonId &&
    !input.snapshot.viaGuardianSubstitution
  ) {
    const person = await prisma.person.findFirst({
      where: { id: subjectPersonId, tenantId: input.tenantId },
      select: { email: true },
    });
    email = normalizeEmailAddress(person?.email);
  }

  if (!email) {
    return { eligible: false, email: null, skipReason: "MISSING_EMAIL" };
  }
  if (!isEligibleEmailAddress(email)) {
    return { eligible: false, email: null, skipReason: "INVALID_EMAIL" };
  }

  if (emailCategory === "SPONSOR_COMMERCIAL") {
    const person = await prisma.person.findFirst({
      where: {
        id: subjectPersonId,
        tenantId: input.tenantId,
        userId: deliveryUserId,
        isActive: true,
      },
      select: { dateOfBirth: true },
    });
    if (!person?.dateOfBirth) {
      return { eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" };
    }
    const policy = await loadTenantCommunicationSafeguardingPolicy(input.tenantId);
    if (isPersonMinorUnderTenantPolicy({
      dateOfBirth: person.dateOfBirth,
      minorAgeThresholdYears: policy.minorAgeThresholdYears,
      referenceDate: new Date(),
    })) {
      return { eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" };
    }
  }

  return { eligible: true, email, skipReason: null };
}
