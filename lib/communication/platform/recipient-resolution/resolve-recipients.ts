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
import { isCommunicationChannel } from "@/lib/communication/platform/channels";
import {
  DEFAULT_CATEGORY_CHANNEL_ELIGIBILITY,
  isCommunicationPreferenceCategory,
} from "@/lib/communication/platform/preference-categories";
import { computeAudienceFingerprint } from "@/lib/communication/platform/recipient-resolution/audience-fingerprint";
import { resolveAudienceCandidates } from "@/lib/communication/platform/recipient-resolution/audience-candidate-resolver";
import { isEligibleEmailAddress, normalizeEmailAddress } from "@/lib/communication/platform-email/email-address";
import { evaluateCommunicationPreferenceForDeliveryUser } from "@/lib/communication/platform/recipient-resolution/preference-seam";
import { loadExplicitUserPreferenceMap } from "@/lib/communication/preferences/communication-preference-service";
import type { RecipientExclusionReasonCode } from "@/lib/communication/platform/recipient-resolution/reason-codes";
import { resolveSenderCommunicationScope } from "@/lib/communication/platform/recipient-resolution/sender-communication-scope";
import { sortPersonIds } from "@/lib/communication/platform/recipient-resolution/set-algebra";
import type {
  EffectiveRecipientResolutionResult,
  RecipientResolutionInput,
} from "@/lib/communication/platform/recipient-resolution/types";
import { prisma } from "@/lib/db/prisma";
import type { RecipientSnapshotRow, RecipientResolutionPipelineResult } from "@/lib/communication/platform/recipient-resolution/pipeline";
import { loadTenantCommunicationSafeguardingPolicy } from "@/lib/communication/platform/safeguarding/tenant-safeguarding-policy";
import { loadGuardianRecipientsForSubjects } from "@/lib/communication/platform/safeguarding/load-guardian-recipients";
import { evaluateCommunicationSafeguarding } from "@/lib/communication/platform/safeguarding/evaluate-communication-safeguarding";
import { isPersonMinorUnderTenantPolicy } from "@/lib/communication/platform/safeguarding/subject-age-policy";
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

type ResolutionOptions = {
  /** Internal IN_APP preview only. Counts all eligible guardian routes without sending. */
  previewRoutes?: (userId: string, viaGuardian: boolean) => void;
  structuralExclusionSelectors?: import("@/lib/communication/platform/audience/structural-targets").StructuralAudienceSelectors;
};

/** One authoritative pass for preview and dispatch. Only the private dispatch
 * wrapper receives delivery identities; preview exposes no raw delivery routes.
 */
async function resolveRecipientRoutes(
  input: RecipientResolutionInput,
  options?: ResolutionOptions,
): Promise<{ core: EffectiveRecipientResolutionResult; deliveryTargets: RecipientSnapshotRow[] }> {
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

  // The current subject/guardian/account graph is shared by preference loading,
  // channel reachability and the actual delivery snapshots. No secondary roster
  // or guardian expansion may re-introduce an excluded account after this pass.
  const needsEmail = input.channel === "EMAIL";
  const policyConfig = await loadTenantCommunicationSafeguardingPolicy(input.tenantId);
  const personRows = await prisma.person.findMany({
    where: { tenantId: input.tenantId, id: { in: scopedIds }, isActive: true },
    select: { id: true, dateOfBirth: true, userId: true, ...(needsEmail ? { email: true } : {}) },
  });
  const personById = new Map(personRows.map((r) => [r.id, r]));
  const guardianMap = await loadGuardianRecipientsForSubjects({
    tenantId: input.tenantId,
    subjectPersonIds: personRows.map(row => row.id),
  });
  const deliveryUserIds = new Set<string>();
  for (const row of personRows) {
    if (row.userId?.trim()) deliveryUserIds.add(row.userId);
    for (const guardian of guardianMap.get(row.id) ?? []) {
      const id = guardian.guardianUserId?.trim();
      if (id) deliveryUserIds.add(id);
    }
  }
  const activeAccounts = deliveryUserIds.size === 0 ? [] : await prisma.user.findMany({
    where: {
      id: { in: [...deliveryUserIds] }, isActive: true,
      tenantMemberships: { some: { tenantId: input.tenantId, isActive: true, tenant: { status: "ACTIVE" } } },
    },
    select: { id: true, ...(needsEmail ? { email: true } : {}) },
  });
  const accountById = new Map(activeAccounts.map(account => [account.id, account]));
  const explicitPreferenceMap = await loadExplicitUserPreferenceMap({
    tenantId: input.tenantId,
    userIds: [...accountById.keys()],
    categories: [input.category],
    channels: [input.channel],
  });
  const now = new Date();
  const eligibleChannel = DEFAULT_CATEGORY_CHANNEL_ELIGIBILITY[input.category].includes(input.channel);
  const effectiveRecipientPersonIds: string[] = [];
  const deliveryTargets: RecipientSnapshotRow[] = [];
  const guardianExpansions: EffectiveRecipientResolutionResult["guardianExpansions"] = [];

  for (const personId of scopedIds) {
    const person = personById.get(personId);
    if (!person) {
      mergeExclusion(exclusionMap, personId, "INACTIVE");
      continue;
    }
    if (!eligibleChannel) {
      mergeExclusion(exclusionMap, personId, "CHANNEL_UNAVAILABLE");
      continue;
    }
    const commercial = input.category === "SPONSOR_COMMERCIAL";
    // Commercial eligibility is adult self only, even when tenant operational
    // safeguarding is disabled. An unknown age is not advertising consent.
    if (commercial && (!person.dateOfBirth || isPersonMinorUnderTenantPolicy({
      dateOfBirth: person.dateOfBirth, minorAgeThresholdYears: policyConfig.minorAgeThresholdYears, referenceDate: now,
    }))) {
      mergeExclusion(exclusionMap, personId, "SAFEGUARDING_POLICY");
      continue;
    }
    const selfUserId = person.userId && accountById.has(person.userId) ? person.userId : null;
    const guardians = (guardianMap.get(personId) ?? []).filter(
      guardian => guardian.guardianUserId && accountById.has(guardian.guardianUserId),
    );
    const evaluation = evaluateCommunicationSafeguarding({
      policy: policyConfig,
      subject: {
        subjectPersonId: personId, dateOfBirth: person.dateOfBirth, selfUserId,
        guardianRecipients: guardians,
      },
      context: { referenceDate: now },
    });
    if (!evaluation.deliveryPermitted) {
      mergeExclusion(exclusionMap, personId, "SAFEGUARDING_POLICY");
      continue;
    }
    const routes = resolveSafeguardingDeliveryTargets({ evaluation, selfUserId });
    let reachableRoute = false;
    let deliverable = false;
    for (const target of routes) {
      const account = accountById.get(target.deliveryUserId);
      if (!account || (commercial && target.viaGuardianSubstitution)) continue;
      if (needsEmail) {
        const address = normalizeEmailAddress(account.email) ??
          (!target.viaGuardianSubstitution && !commercial ? normalizeEmailAddress(person.email) : null);
        if (!address || !isEligibleEmailAddress(address)) continue;
      }
      reachableRoute = true;
      const preference = await evaluateCommunicationPreferenceForDeliveryUser({
        tenantId: input.tenantId,
        deliveryUserId: target.deliveryUserId,
        category: input.category,
        channel: input.channel,
        explicitMap: explicitPreferenceMap,
      });
      if (!preference.allowed) continue;
      deliverable = true;
      collect?.(target.deliveryUserId, target.viaGuardianSubstitution);
      if (input.mode === "DISPATCH") {
        deliveryTargets.push({ ...target, channel: input.channel, capturedAt: resolvedAt });
      }
      if (target.viaGuardianSubstitution && target.guardianPersonId) {
        const guardian = guardians.find(g => g.guardianPersonId === target.guardianPersonId);
        guardianExpansions.push({
          sourcePersonId: personId, guardianPersonId: target.guardianPersonId,
          policyReason: guardian?.isPrimary ? "PRIMARY_GUARDIAN" : "GUARDIAN",
        });
      }
    }
    if (!deliverable) {
      mergeExclusion(exclusionMap, personId, reachableRoute ? "PREFERENCE_BLOCKED" : "CHANNEL_UNAVAILABLE");
      continue;
    }
    effectiveRecipientPersonIds.push(personId);
  }
  const sortedEffective = sortPersonIds(effectiveRecipientPersonIds);

  const effectiveSet = new Set(sortedEffective);
  const excludedRecipientsFixed = [...exclusionMap.entries()]
    .filter(([personId]) => !effectiveSet.has(personId))
    .map(([personId, codes]) => ({
      personId,
      reasonCodes: [...codes].sort() as RecipientExclusionReasonCode[],
    }))
    .sort((a, b) => a.personId.localeCompare(b.personId));

  const core: EffectiveRecipientResolutionResult = {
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
  return { core, deliveryTargets };
}

/** Authoritative recipient resolution for previews (no raw delivery identities). */
export async function resolveCommunicationRecipients(
  input: RecipientResolutionInput,
  options?: ResolutionOptions,
): Promise<EffectiveRecipientResolutionResult> {
  return (await resolveRecipientRoutes(input, options)).core;
}

/** Dispatch returns only routes that passed the same account, preference and
 * safeguarding checks as preview, preserving the existing snapshot contract.
 */
export async function resolveCommunicationRecipientsForDispatch(
  input: RecipientResolutionInput,
  communicationDispatchRef: string,
  options?: Pick<ResolutionOptions, "structuralExclusionSelectors">,
) {
  const { core, deliveryTargets } = await resolveRecipientRoutes({ ...input, mode: "DISPATCH" }, options);
  const pipeline: RecipientResolutionPipelineResult = {
    subjectPersonIds: core.effectiveRecipientPersonIds,
    skippedSubjects: core.excludedRecipients.map(recipient => ({
      personId: recipient.personId, reason: recipient.reasonCodes[0] ?? "CHANNEL_UNAVAILABLE",
    })),
    deliveryTargets,
  };
  return { core, pipeline, communicationDispatchRef };
}
