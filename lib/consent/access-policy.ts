import { PERMISSIONS as P, type PermissionKey } from "@/lib/permissions/permissions";

/** Explicit existing tenant-wide rights. A contact or privacy operation is
 * not implied by club administration or by an organisational function. */
export const consentCampaignReadKeys = [P.PEOPLE_VIEW, P.PEOPLE_CONTACT_VIEW] as const;
export const consentCampaignKeys = [P.CONSENT_LINK_ISSUE, ...consentCampaignReadKeys] as const;
export const consentAuthorityReviewKeys = [P.PEOPLE_VIEW, P.CONSENT_EVIDENCE_VERIFY] as const;
export const consentSelfRouteKeys = [...consentCampaignKeys, P.CONSENT_EVIDENCE_VERIFY] as const;
export const consentCsvRoutingKeys = [...consentSelfRouteKeys, P.PEOPLE_CONTACT_MANAGE] as const;
export const consentCampaignAuditKeys = [...consentCampaignKeys, P.CONSENT_AUDIT_VIEW] as const;

type Sources = { tenant: readonly string[]; platform?: readonly string[]; denied: ReadonlySet<string> };
/** Also used in the access editor as an explanation, never a client-supplied grant. */
export function consentEffectiveAccess(sources: Sources) {
  const all = (keys: readonly PermissionKey[]) => keys.every(key =>
    !sources.denied.has(key) && (sources.tenant.includes(key) || sources.platform?.includes(key) === true));
  return {
    campaign: all(consentCampaignKeys),
    reviewAuthority: all(consentAuthorityReviewKeys),
    reviewSelfRoute: all(consentSelfRouteKeys),
    bindCsvRoute: all(consentCsvRoutingKeys),
    campaignAudit: all(consentCampaignAuditKeys),
    approveTemplate: all([P.CONSENT_TEMPLATE_APPROVE]),
    recordDecision: all([P.CONSENT_DECISION_RECORD]),
  };
}
