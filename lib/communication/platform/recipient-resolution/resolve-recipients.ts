/**
 * SCE-COMM-03 — canonical Communication recipient resolution entry point.
 *
 * Effective recipients = selected target ∩ sender communication scope ∩ recipient eligibility.
 *
 * Application code MUST use this module (or thin authorized wrappers) — not raw
 * target-group-resolver or requirement audience helpers for communication sends.
 */

import { validateCommunicationContextRef } from "@/lib/communication/platform/communication-context";
import { validateCommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-validation";
import { intersectAudienceWithSenderScope } from "@/lib/communication/platform/authorization/communication-authorization";
import type { CommunicationChannel } from "@/lib/communication/platform/channels";
import { isCommunicationChannel } from "@/lib/communication/platform/channels";
import {
  DEFAULT_CATEGORY_CHANNEL_ELIGIBILITY,
  isCommunicationPreferenceCategory,
} from "@/lib/communication/platform/preference-categories";
import { computeAudienceFingerprint } from "@/lib/communication/platform/recipient-resolution/audience-fingerprint";
import { resolveAudienceCandidates } from "@/lib/communication/platform/recipient-resolution/audience-candidate-resolver";
import {
  isPersonEligibleForChannel,
  loadPersonChannelProfiles,
} from "@/lib/communication/platform/recipient-resolution/channel-eligibility";
import { loadGuardianExpansionsForSubjects } from "@/lib/communication/platform/recipient-resolution/guardian-expansion";
import { evaluateCommunicationPreferenceForDeliveryUser } from "@/lib/communication/platform/recipient-resolution/preference-seam";
import { loadExplicitUserPreferenceMap } from "@/lib/communication/preferences/communication-preference-service";
import { loadSubjectPersonNotificationContexts } from "@/lib/notifications/requirement-recipient-resolution";
import type { RecipientExclusionReasonCode } from "@/lib/communication/platform/recipient-resolution/reason-codes";
import { resolveSenderCommunicationScope } from "@/lib/communication/platform/recipient-resolution/sender-communication-scope";
import { sortPersonIds } from "@/lib/communication/platform/recipient-resolution/set-algebra";
import type {
  EffectiveRecipientResolutionResult,
  RecipientResolutionInput,
} from "@/lib/communication/platform/recipient-resolution/types";
import { prisma } from "@/lib/db/prisma";
import { runRecipientResolutionPipeline } from "@/lib/communication/platform/recipient-resolution/pipeline";
import { createAudienceCandidateResolutionPort } from "@/lib/communication/platform/recipient-resolution/audience-candidate-resolver";
import { createGuardianExpansionPortForTenant } from "@/lib/communication/platform/recipient-resolution/guardian-expansion";
import { loadTenantCommunicationSafeguardingPolicy } from "@/lib/communication/platform/safeguarding/tenant-safeguarding-policy";
import { loadGuardianRecipientsForSubjects } from "@/lib/communication/platform/safeguarding/load-guardian-recipients";
import { evaluateCommunicationSafeguarding } from "@/lib/communication/platform/safeguarding/evaluate-communication-safeguarding";
import { resolveSafeguardingDeliveryTargets } from "@/lib/communication/platform/safeguarding/resolve-safeguarding-delivery-targets";

export class RecipientResolutionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecipientResolutionValidationError";
  }
}

function assertValidInput(input: RecipientResolutionInput): void {
  if (!input.tenantId?.trim()) {
    throw new RecipientResolutionValidationError("tenantId is required");
  }
  if (!input.senderActor?.userId?.trim()) {
    throw new RecipientResolutionValidationError("senderActor.userId is required");
  }
  const audienceErr = validateCommunicationAudienceSpec(input.audience);
  if (audienceErr) throw new RecipientResolutionValidationError(audienceErr);
  const ctxErr = validateCommunicationContextRef(input.tenantId, input.context);
  if (ctxErr) throw new RecipientResolutionValidationError(ctxErr);
  if (!isCommunicationChannel(input.channel)) {
    throw new RecipientResolutionValidationError("invalid channel");
  }
  if (!isCommunicationPreferenceCategory(input.category)) {
    throw new RecipientResolutionValidationError("invalid preference category");
  }
}

function mergeExclusion(
  map: Map<string, Set<RecipientExclusionReasonCode>>,
  personId: string,
  code: RecipientExclusionReasonCode,
) {
  const existing = map.get(personId) ?? new Set<RecipientExclusionReasonCode>();
  existing.add(code);
  map.set(personId, existing);
}

async function deliveryUserReachableForChannel(input: {
  tenantId: string;
  deliveryUserId: string;
  channel: CommunicationChannel;
  category: import("@/lib/communication/platform/preference-categories").CommunicationPreferenceCategory;
}): Promise<boolean> {
  const allowedChannels = DEFAULT_CATEGORY_CHANNEL_ELIGIBILITY[input.category];
  if (!allowedChannels.includes(input.channel)) return false;
  if (input.channel === "EMAIL") {
    const user = await prisma.user.findFirst({
      where: { id: input.deliveryUserId, tenantId: input.tenantId, isActive: true },
      select: { email: true },
    });
    return Boolean(user?.email?.trim());
  }
  return true;
}

/**
 * Authoritative recipient resolution for preview and dispatch modes.
 */
export async function resolveCommunicationRecipients(
  input: RecipientResolutionInput,
  options?: {
    /** Internal IN_APP preview only. Counts all eligible guardian routes without sending. */
    previewRoutes?: (userId: string, viaGuardian: boolean) => void;
    structuralExclusionSelectors?: import("@/lib/communication/platform/audience/structural-targets").StructuralAudienceSelectors;
  },
): Promise<EffectiveRecipientResolutionResult> {
  assertValidInput(input);
  const collect = input.mode === "PREVIEW" && input.channel === "IN_APP" ? options?.previewRoutes : undefined;
  const resolvedAt = new Date().toISOString();
  const fingerprint = computeAudienceFingerprint(input.audience);
  const exclusionMap = new Map<string, Set<RecipientExclusionReasonCode>>();

  const audienceResult = await resolveAudienceCandidates({
    tenantId: input.tenantId,
    audience: input.audience,
    structuralExclusionSelectors: options?.structuralExclusionSelectors,
    senderUserId: input.senderActor.userId,
  });
  for (const row of audienceResult.excludedRecipients) {
    for (const code of row.reasonCodes) mergeExclusion(exclusionMap, row.personId, code);
  }

  const candidatePersonIds = audienceResult.candidatePersonIds;
  const senderScopeResult = await resolveSenderCommunicationScope({
    tenantId: input.tenantId,
    senderUserId: input.senderActor.userId,
    context: input.context,
    mode: input.mode,
  });

  const scopedIds = intersectAudienceWithSenderScope(
    candidatePersonIds,
    senderScopeResult.scope,
  );
  const scopedSet = new Set(scopedIds);
  for (const personId of candidatePersonIds) {
    if (!scopedSet.has(personId)) {
      mergeExclusion(exclusionMap, personId, "OUTSIDE_SENDER_SCOPE");
    }
  }

  // An in-app count needs no email addresses or notification display names.
  // Build the profile and preference lookup from the same active accounts as
  // safeguarding. A second, older roster can reintroduce a detached account
  // or miss a newly linked guardian's opt-out.
  const channelProfiles = collect ? null : await loadPersonChannelProfiles(input.tenantId, scopedIds);
  const deliveryUserIdsForPrefs = new Set<string>();
  const loadPreferences = () => loadExplicitUserPreferenceMap({
    tenantId: input.tenantId,
    userIds: [...deliveryUserIdsForPrefs],
    categories: [input.category],
    channels: [input.channel],
  });
  if (!collect) {
    const notificationContexts = await loadSubjectPersonNotificationContexts(input.tenantId, scopedIds);
    for (const personId of scopedIds) {
      const ctx = notificationContexts.get(personId);
      if (ctx?.selfUserId) deliveryUserIdsForPrefs.add(ctx.selfUserId);
      for (const guardianUserId of ctx?.guardianUserIds ?? []) {
        deliveryUserIdsForPrefs.add(guardianUserId);
      }
    }
  }
  const notificationPreferences = collect ? null : await loadPreferences();
  const policyConfig = await loadTenantCommunicationSafeguardingPolicy(input.tenantId);
  const personRows = await prisma.person.findMany({
    where: { tenantId: input.tenantId, id: { in: scopedIds }, ...(collect ? { isActive: true } : {}) },
    select: { id: true, dateOfBirth: true, userId: true },
  });
  const personById = new Map(personRows.map((r) => [r.id, r]));
  const profiles = channelProfiles ?? new Map(personRows.map(row => [row.id, {
    personId: row.id, userId: row.userId, email: null, isActive: true,
  }] as const));
  const guardianMap = await loadGuardianRecipientsForSubjects({
    tenantId: input.tenantId,
    subjectPersonIds: collect ? personRows.map(row => row.id) : scopedIds,
  });
  if (collect) {
    for (const row of personRows) {
      if (row.userId?.trim()) deliveryUserIdsForPrefs.add(row.userId);
      for (const guardian of guardianMap.get(row.id) ?? []) {
        const id = guardian.guardianUserId?.trim();
        if (id) deliveryUserIdsForPrefs.add(id);
      }
    }
  }
  const explicitPreferenceMap = notificationPreferences ?? await loadPreferences();
  const now = new Date();

  const effectiveRecipientPersonIds: string[] = [];
  for (const personId of scopedIds) {
    const profile = profiles.get(personId);
    if (!profile?.isActive) {
      mergeExclusion(exclusionMap, personId, "INACTIVE");
      continue;
    }

    const personRow = personById.get(personId);
    const evaluation = evaluateCommunicationSafeguarding({
      policy: policyConfig,
      subject: {
        subjectPersonId: personId,
        dateOfBirth: personRow?.dateOfBirth ?? null,
        selfUserId: personRow?.userId ?? profile.userId,
        guardianRecipients: guardianMap.get(personId) ?? [],
      },
      context: { referenceDate: now },
    });
    const deliveryTargets = resolveSafeguardingDeliveryTargets({
      evaluation,
      selfUserId: personRow?.userId ?? profile.userId,
    });
    if (!evaluation.deliveryPermitted) {
      mergeExclusion(exclusionMap, personId, "SAFEGUARDING_POLICY");
      continue;
    }

    if (deliveryTargets.length === 0) {
      if (
        !isPersonEligibleForChannel({
          profile,
          channel: input.channel,
          category: input.category,
        })
      ) {
        mergeExclusion(exclusionMap, personId, "CHANNEL_UNAVAILABLE");
        continue;
      }
      effectiveRecipientPersonIds.push(personId);
      continue;
    }

    let deliverable = false;
    for (const target of deliveryTargets) {
      const preference = await evaluateCommunicationPreferenceForDeliveryUser({
        tenantId: input.tenantId,
        deliveryUserId: target.deliveryUserId,
        category: input.category,
        channel: input.channel,
        explicitMap: explicitPreferenceMap,
      });
      if (!preference.allowed) continue;
      const reachable = await deliveryUserReachableForChannel({
        tenantId: input.tenantId,
        deliveryUserId: target.deliveryUserId,
        channel: input.channel as CommunicationChannel,
        category: input.category,
      });
      if (!reachable) continue;
      deliverable = true;
      if (!collect) break;
      collect(target.deliveryUserId, target.viaGuardianSubstitution);
    }

    if (!deliverable) {
      const selfEligible = isPersonEligibleForChannel({
        profile,
        channel: input.channel,
        category: input.category,
      });
      mergeExclusion(
        exclusionMap,
        personId,
        selfEligible ? "PREFERENCE_BLOCKED" : "CHANNEL_UNAVAILABLE",
      );
      continue;
    }

    effectiveRecipientPersonIds.push(personId);
  }

  const sortedEffective = sortPersonIds(effectiveRecipientPersonIds);
  const guardianExpansions = collect
    ? sortedEffective.flatMap(sourcePersonId =>
        (guardianMap.get(sourcePersonId) ?? []).map(guardian => ({
          sourcePersonId,
          guardianPersonId: guardian.guardianPersonId,
          policyReason: guardian.isPrimary ? "PRIMARY_GUARDIAN" : "GUARDIAN",
        })),
      )
    : await loadGuardianExpansionsForSubjects({
        tenantId: input.tenantId,
        subjectPersonIds: sortedEffective,
      });

  const effectiveSet = new Set(sortedEffective);
  const excludedRecipientsFixed = [...exclusionMap.entries()]
    .filter(([personId]) => !effectiveSet.has(personId))
    .map(([personId, codes]) => ({
      personId,
      reasonCodes: [...codes].sort() as RecipientExclusionReasonCode[],
    }))
    .sort((a, b) => a.personId.localeCompare(b.personId));

  return {
    candidatePersonIds,
    effectiveRecipientPersonIds: sortedEffective,
    excludedRecipients: excludedRecipientsFixed,
    guardianExpansions,
    summary: {
      candidateCount: candidatePersonIds.length,
      excludedCount: excludedRecipientsFixed.length,
      effectiveCount: sortedEffective.length,
    },
    metadata: {
      tenantId: input.tenantId,
      resolvedAt,
      audienceFingerprint: fingerprint,
      context: input.context,
      channel: input.channel,
      mode: input.mode,
      preferenceEvaluation: "EVALUATED",
      senderScopeLimitedPreview: senderScopeResult.previewScopeLimited,
    },
    inclusionReasonsByPersonId: Object.fromEntries(
      sortedEffective.map((id) => [id, [] as RecipientExclusionReasonCode[]]),
    ),
  };
}

/** Dispatch pipeline wrapper producing delivery snapshot rows via COMM-01 orchestration. */
export async function resolveCommunicationRecipientsForDispatch(
  input: RecipientResolutionInput,
  communicationDispatchRef: string,
  options?: {
    structuralExclusionSelectors?: import("@/lib/communication/platform/audience/structural-targets").StructuralAudienceSelectors;
  },
) {
  const core = await resolveCommunicationRecipients(
    { ...input, mode: "DISPATCH" },
    options,
  );
  const pipeline = await runRecipientResolutionPipeline(
    {
      tenantId: input.tenantId,
      audience: input.audience,
      senderScope: (
        await resolveSenderCommunicationScope({
          tenantId: input.tenantId,
          senderUserId: input.senderActor.userId,
          context: input.context,
          mode: "DISPATCH",
        })
      ).scope,
      category: input.category,
      channel: input.channel,
      eligibilityForSubject: (personId) => {
        if (!core.effectiveRecipientPersonIds.includes(personId)) return null;
        return {
          subjectPersonId: personId,
          category: input.category,
          channel: input.channel,
          channelAllowedByPreference: true,
          safeguardingAllowsChannel: true,
        };
      },
    },
    {
      audience: createAudienceCandidateResolutionPort(),
      guardians: await createGuardianExpansionPortForTenant(input.tenantId),
    },
  );

  return { core, pipeline, communicationDispatchRef };
}

