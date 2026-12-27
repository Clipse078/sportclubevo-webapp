import { prisma } from "@/lib/db/prisma";
import type { PlatformCommunicationRecipientKind } from "@prisma/client";
import type { CommunicationPreferenceCategory } from "@/lib/communication/platform/preference-categories";
import { evaluateCommunicationDeliveryPreference } from "@/lib/communication/preferences/evaluate-communication-delivery-preference";
import {
  EXTERNAL_EMAIL_DELIVERY_CANDIDATE,
  type ExternalSnapshotDeliveryCapability,
} from "@/lib/communication/platform-email/delivery-capability";
import { isEligibleEmailAddress, normalizeEmailAddress } from "@/lib/communication/platform-email/email-address";
import { evaluateCommunicationSafeguarding } from "@/lib/communication/platform/safeguarding/evaluate-communication-safeguarding";
import { resolveSafeguardingDeliveryTargets } from "@/lib/communication/platform/safeguarding/resolve-safeguarding-delivery-targets";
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
  guardianPersonId?: string | null;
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
    // No canonical delivery account/guardian preference. A linked, unregistered
    // person is not an external contact and must not bypass safeguarding.
    return { eligible: false, email: null, skipReason: "INTERNAL_NO_CHANNEL" };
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
    const contactId = input.snapshot.communicationExternalContactId?.trim();
    if (!contactId || input.snapshot.viaGuardianSubstitution || subjectPersonId ||
        input.snapshot.deliveryUserId) {
      return { eligible: false, email: null, skipReason: "EXTERNAL_NOT_CANDIDATE" };
    }
    const contact = await prisma.communicationExternalContact.findFirst({
      where: { id: contactId, tenantId: input.tenantId, status: "ACTIVE", tenant: { status: "ACTIVE" } },
      select: { emailNormalized: true },
    });
    if (!contact || normalizeEmailAddress(contact.emailNormalized) !== email) {
      return { eligible: false, email: null, skipReason: "EXTERNAL_NOT_CANDIDATE" };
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
        tenant: { status: "ACTIVE" },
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

  const activeTenantMembership = {
    isActive: true,
    tenantMemberships: { some: { tenantId: input.tenantId, isActive: true, tenant: { status: "ACTIVE" as const } } },
  };
  const user = await prisma.user.findFirst({
    where: { id: deliveryUserId, ...activeTenantMembership },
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
  // Advertising must never be redirected to a profile address.
  if (!email && emailCategory === "SPONSOR_COMMERCIAL") {
    return { eligible: false, email: null, skipReason: "MISSING_EMAIL" };
  }
  const safeguardingBlocked = { eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" } as const;
  if (!subjectPersonId) return safeguardingBlocked;
  const viaGuardian = input.snapshot.viaGuardianSubstitution === true;
  const subject = await prisma.person.findFirst({
    where: {
      id: subjectPersonId,
      tenantId: input.tenantId,
      isActive: true,
      ...(viaGuardian ? {} : { userId: deliveryUserId }),
    },
    select: { email: !viaGuardian, dateOfBirth: true, userId: true },
  });
  if (!subject) return safeguardingBlocked;
  const policy = await loadTenantCommunicationSafeguardingPolicy(input.tenantId);
  const isMinor = subject.dateOfBirth
    ? isPersonMinorUnderTenantPolicy({
      dateOfBirth: subject.dateOfBirth,
      minorAgeThresholdYears: policy.minorAgeThresholdYears,
      referenceDate: new Date(),
    })
    : input.snapshot.subjectMinorAtDispatch === true;
  if (emailCategory === "SPONSOR_COMMERCIAL" && (!subject.dateOfBirth || isMinor)) {
    return safeguardingBlocked;
  }

  if (viaGuardian) {
    // A frozen guardian snapshot is not a continuing authorization. Reapply the
    // current policy to active same-tenant relationships and active accounts;
    // do not redirect to a different guardian or to the child's email.
    if (!input.snapshot.guardianPersonId || !policy.safeguardingEnabled || !isMinor) {
      return safeguardingBlocked;
    }
    const relationships = await prisma.guardianRelationship.findMany({
      where: {
        tenantId: input.tenantId,
        childPersonId: subjectPersonId,
        childPerson: { tenantId: input.tenantId, isActive: true },
        guardianPerson: { tenantId: input.tenantId, isActive: true, user: activeTenantMembership },
      },
      select: {
        id: true, guardianPersonId: true, isPrimary: true,
        guardianPerson: { select: { userId: true } },
      },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }, { id: "asc" }],
    });
    const evaluation = evaluateCommunicationSafeguarding({
      policy,
      subject: {
        subjectPersonId, dateOfBirth: subject.dateOfBirth, selfUserId: subject.userId,
        subjectIsMinorOverride: isMinor,
        guardianRecipients: relationships.map((relationship) => ({
          relationshipId: relationship.id,
          guardianPersonId: relationship.guardianPersonId,
          guardianUserId: relationship.guardianPerson.userId,
          isPrimary: relationship.isPrimary,
        })),
      },
    });
    const stillAuthorized = resolveSafeguardingDeliveryTargets({ evaluation, selfUserId: subject.userId })
      .some((target) => target.viaGuardianSubstitution &&
        target.deliveryUserId === deliveryUserId &&
        target.guardianPersonId === input.snapshot.guardianPersonId);
    if (!stillAuthorized) return safeguardingBlocked;
  } else {
    if (policy.safeguardingEnabled && isMinor &&
        (policy.guardianOnlyDeliveryRequired || !policy.allowDirectMinorDelivery)) {
      return safeguardingBlocked;
    }
    // Only the currently linked active subject may provide the fallback address.
    if (!email) email = normalizeEmailAddress(subject.email);
  }

  if (!email) {
    return { eligible: false, email: null, skipReason: "MISSING_EMAIL" };
  }
  if (!isEligibleEmailAddress(email)) {
    return { eligible: false, email: null, skipReason: "INVALID_EMAIL" };
  }

  return { eligible: true, email, skipReason: null };
}
