import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { directMessageScope, DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS } from "@/lib/communication/direct/route-access";
import { inboxOperationCapabilities, INBOX_REPLY_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { clubDomainCapabilities } from "@/lib/permissions/domain-access-policy";

/** Who may stage canonical CommunicationAttachment uploads for compose surfaces. */
export const COMMUNICATION_ATTACHMENT_UPLOAD_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.REGISTRATIONS_EDIT,
  PERMISSIONS.COMMUNICATION_CLUB_SEND,
  PERMISSIONS.COMMUNICATION_TEAM_SEND,
  ...INBOX_REPLY_PERMISSIONS,
  ...DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS,
  PERMISSIONS.MELDUNGEN_SUBMIT,
  PERMISSIONS.MELDUNGEN_HANDLE,
  ...TENANT_ADMINISTRATION_PERMISSIONS,
];

export const COMMUNICATION_ATTACHMENT_DOWNLOAD_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.REGISTRATIONS_VIEW,
  PERMISSIONS.REGISTRATIONS_EDIT,
  PERMISSIONS.MELDUNGEN_SUBMIT,
  PERMISSIONS.MELDUNGEN_HANDLE,
  PERMISSIONS.MELDUNGEN_VIEW_ALL,
  PERMISSIONS.COMMUNICATION_INBOX_VIEW,
  PERMISSIONS.COMMUNICATION_INBOX_MANAGE,
  PERMISSIONS.COMMUNICATION_INBOX_REPLY,
  PERMISSIONS.COMMUNICATION_CLUB_VIEW,
  PERMISSIONS.COMMUNICATION_CLUB_SEND,
  PERMISSIONS.COMMUNICATION_TEAM_VIEW,
  PERMISSIONS.COMMUNICATION_TEAM_SEND,
  ...TENANT_ADMINISTRATION_PERMISSIONS,
];


export const COMPOSER_ATTACHMENT_PURPOSES = ["INBOX_REPLY", "CLUB_MESSAGE", "CAMPAIGN", "DIRECT_MESSAGE"] as const;
export type ComposerAttachmentPurpose = typeof COMPOSER_ATTACHMENT_PURPOSES[number];

export function isComposerAttachmentPurpose(value: unknown): value is ComposerAttachmentPurpose {
  return typeof value === "string" && COMPOSER_ATTACHMENT_PURPOSES.some(purpose => purpose === value);
}

/** Staging bytes never grants the ability to send or to attach to another
 * record. The destination must independently authorize actual use. A
 * legacy composer may omit purpose, but still needs a live staging right. */
export function canStageComposerAttachment(
  effective: { tenant: readonly string[]; denied: ReadonlySet<string>; legacyDomainAdmin: boolean },
  purpose: ComposerAttachmentPurpose | null,
): boolean {
  const inboxReply = inboxOperationCapabilities(effective).canReply;
  const clubSend = clubDomainCapabilities(effective, effective.legacyDomainAdmin).canSend;
  const direct = directMessageScope(effective) !== "NONE";
  if (purpose === "INBOX_REPLY") return inboxReply;
  if (purpose === "CLUB_MESSAGE" || purpose === "CAMPAIGN") return clubSend;
  if (purpose === "DIRECT_MESSAGE") return direct;
  return inboxReply || clubSend || direct || [
    PERMISSIONS.REGISTRATIONS_EDIT, PERMISSIONS.MELDUNGEN_SUBMIT, PERMISSIONS.MELDUNGEN_HANDLE,
  ].some(key => effective.tenant.includes(key));
}
