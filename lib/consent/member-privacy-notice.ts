import "server-only";
import type { PrismaClient } from "@prisma/client";
import {
  isOwnAccountMembershipActive,
  ownAccountActiveMembershipWhere,
  ownAccountMembershipScope,
} from "@/lib/auth/active-tenant-membership";
import { readAuthorityPolicyWording } from "./authority-policy";
import { inspectConsentCampaignPolicies, type ConsentCampaignPolicyScope } from "./campaign-policy-readiness";
import { verifyConsentTemplateVersion } from "./template-version";

const fields = {
  id: true, tenantId: true, status: true, locale: true, wordingJson: true, wordingHash: true,
  approvedAt: true, approvedByPersonId: true,
} as const;

type Member = Parameters<typeof ownAccountMembershipScope>[0];

/**
 * Read-only projection for the proposed member notice. No route or consent action.
 * The server must supply the trusted club version pins independently of the rows
 * being inspected. Never accept policy IDs or hashes from a client.
 */
export async function readMemberPrivacyNotice(
  db: PrismaClient,
  user: Member | null | undefined,
  configured: Readonly<ConsentCampaignPolicyScope> | null,
) {
  if (!user?.id) return { status: 401 } as const;
  const scope = ownAccountMembershipScope(user);
  if (!scope) return { status: 403 } as const;
  const { tenantId, userId, membershipId: membership } = scope;
  const identity = { tenantId, userId, membership };
  const unavailable = { status: 200, body: { ...identity, notice: null } } as const;
  const pin = configured?.tenantId === tenantId ? { ...configured } : null;
  const unavailableIfStillMember = async () => await isOwnAccountMembershipActive(db, scope)
    ? unavailable : { status: 403 } as const;
  if (!pin) return unavailableIfStillMember();
  const approved = { tenantId, status: "APPROVED" };
  const clubMedia = { ...approved, wordingJson: { path: ["choiceMode"], equals: "CLUB_MEDIA" } };
  const snapshot = await db.$transaction(async tx => {
    if (!await isOwnAccountMembershipActive(tx, scope)) return null;
    const templates = await tx.personConsentTemplateVersion.findMany({
      where: clubMedia, select: fields, take: 2,
    });
    const authorities = await tx.personConsentAuthorityPolicyVersion.findMany({
      where: approved, select: fields, take: 2,
    });
    return { templates, authorities };
  }, { isolationLevel: "RepeatableRead" });

  if (!snapshot) return { status: 403 } as const;
  const { templates, authorities } = snapshot;
  const [template] = templates;
  const [policy] = authorities;
  const now = Date.now();
  const validApprovalDate = (value: Date | null) => value !== null &&
    Number.isFinite(value.getTime()) && value.getTime() <= now;
  if (templates.length !== 1 || authorities.length !== 1 ||
      !template.approvedAt || !policy.approvedAt ||
      !validApprovalDate(template.approvedAt) || !validApprovalDate(policy.approvedAt) ||
      !template.approvedByPersonId || !policy.approvedByPersonId ||
      template.locale !== policy.locale) return unavailableIfStillMember();

  let notice;
  try {
    if (!inspectConsentCampaignPolicies(pin, snapshot).policiesReady) return unavailableIfStillMember();
    const media = verifyConsentTemplateVersion(
      { tenantId, versionId: template.id },
      { tenantId, versionId: template.id, wording: template.wordingJson, wordingHash: template.wordingHash },
    ).wording;
    const authority = readAuthorityPolicyWording(policy.wordingJson);
    if (!authority.privacyNotice) return unavailableIfStillMember();
    notice = {
      controller: media.controller,
      privacyNotice: media.privacyNotice,
      authorityNotice: authority.privacyNotice,
      withdrawal: media.withdrawalInstructions,
      locale: template.locale,
      approvedAt: new Date(Math.max(template.approvedAt.getTime(), policy.approvedAt.getTime())).toISOString(),
    };
  } catch {
    // Malformed pins or wording are not an invitation to try another version.
    return unavailableIfStillMember();
  }

  // Observe revocations after the snapshot in one fresh membership query.
  // Require the exact approved records and no new competing approvals.
  const live = await db.tenantMembership.findFirst({
    where: {
      ...ownAccountActiveMembershipWhere(scope),
      tenant: {
        status: "ACTIVE",
        consentTemplateVersions: {
          some: { ...template, wordingJson: { equals: template.wordingJson! } },
          none: { ...clubMedia, id: { not: template.id } },
        },
        consentAuthorityPolicies: {
          some: { ...policy, wordingJson: { equals: policy.wordingJson! } },
          none: { ...approved, id: { not: policy.id } },
        },
      },
    },
    select: { id: true },
  });
  if (!live) {
    return unavailableIfStillMember();
  }
  return { status: 200, body: { ...identity, notice } } as const;
}
