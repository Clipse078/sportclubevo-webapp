// Pure projection shared by actual domain guards and the authorized access
// review. The caller must establish current exact-tenant membership, effective
// permission sources and canonical administrator assignment beforehand. Never
// accept a client-provided snapshot as authority.
import { consentEffectiveAccess } from "@/lib/consent/access-policy";
import { financeEffectiveAccess } from "@/lib/finance/finance-effective-access";
import { clubEventAudienceCapabilities } from "@/lib/events/club-event-participation-audience-policy";
import { PERMISSIONS as P } from "./permissions";
import { canViewInboxMailboxSettings, inboxOperationCapabilities } from "@/lib/communication/inbox/authorization";
import { directMessageScope } from "@/lib/communication/direct/route-access";

type Sources = { tenant: readonly string[]; denied: ReadonlySet<string> };

export function sponsorDomainCapabilities(effective: Sources, admin: boolean) {
  const has = (key: string) => effective.tenant.includes(key);
  const adminManage = admin && !effective.denied.has(P.SPONSORING_MANAGE);
  const adminView = adminManage && !effective.denied.has(P.SPONSORING_VIEW);
  const canViewSponsorData = has(P.SPONSORING_VIEW) || has(P.SPONSORING_MANAGE) || adminView;
  const canManageSponsorData = canViewSponsorData && (has(P.SPONSORING_MANAGE) || adminManage);
  return {
    canViewSponsorData,
    canSelectSponsorAudience: canViewSponsorData,
    canManageSponsorData,
    canDeleteSponsorData: admin && canManageSponsorData,
  };
}

export function clubDomainCapabilities(effective: Sources, admin: boolean) {
  const has = (key: string) => effective.tenant.includes(key);
  const adminSend = admin && !effective.denied.has(P.COMMUNICATION_CLUB_SEND);
  const adminView = admin && !effective.denied.has(P.COMMUNICATION_CLUB_VIEW);
  const hasSend = has(P.COMMUNICATION_CLUB_SEND);
  const canView = has(P.COMMUNICATION_CLUB_VIEW) || hasSend ||
    has(P.COMMUNICATION_ZIELGRUPPEN_MANAGE) || adminView;
  const canSend = canView && (hasSend || adminSend);
  const engagementDetailDenied = effective.denied.has(P.COMMUNICATION_CLUB_ENGAGEMENT_DETAIL);
  const canViewEngagementDetail = !engagementDetailDenied &&
    (has(P.COMMUNICATION_CLUB_ENGAGEMENT_DETAIL) || canSend);
  return { canView, canSend, canManageDrafts: canSend, canViewEngagementDetail, engagementDetailDenied };
}

export function templateDomainCapabilities(effective: Sources, admin: boolean) {
  const has = (key: string) => effective.tenant.includes(key);
  const adminManage = admin && !effective.denied.has(P.COMMUNICATION_TEMPLATES_MANAGE);
  const adminView = admin && !effective.denied.has(P.COMMUNICATION_TEMPLATES_VIEW);
  const directManage = has(P.COMMUNICATION_TEMPLATES_MANAGE);
  const canView = directManage || has(P.COMMUNICATION_TEMPLATES_VIEW) || adminView;
  return { canView, canManage: canView && (directManage || adminManage) };
}

/** A sponsor record and the shared inbox are independent domains. Reading
 * sponsor data is not authority to send a private message. */
export function sponsorMessageCapabilities(effective: Sources, admin: boolean) {
  const sponsor = sponsorDomainCapabilities(effective, admin);
  const inbox = inboxOperationCapabilities(effective);
  return {
    canView: sponsor.canViewSponsorData && inbox.canView,
    canSend: sponsor.canManageSponsorData && inbox.canReply,
    canViewSponsor: sponsor.canViewSponsorData,
    replyDenied: inbox.replyDenied,
  };
}

export function domainCapabilityReview(effective: Sources & { platform?: readonly string[] }, admin: boolean) {
  return {
    finance: financeEffectiveAccess(effective),
    consent: consentEffectiveAccess(effective),
    sponsoring: sponsorDomainCapabilities(effective, admin),
    sponsorMessages: sponsorMessageCapabilities(effective, admin),
    communication: clubDomainCapabilities(effective, admin),
    templates: templateDomainCapabilities(effective, admin),
    directMessageScope: directMessageScope(effective),
    inboxOperations: inboxOperationCapabilities(effective),
    clubEventAudience: clubEventAudienceCapabilities({ ...effective, platform: effective.platform ?? [] }),
    mailboxSettings: { canView: canViewInboxMailboxSettings(effective), denied: effective.denied.has(P.COMMUNICATION_INBOX_SETTINGS) },
    legacyAdministratorRule: admin,
  };
}
export type DomainCapabilityReview = ReturnType<typeof domainCapabilityReview>;
