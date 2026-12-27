/**
 * SCE-EVENTS-AUDIENCE-01 — Veranstaltungen-scoped gates (not team communication).
 */

import { readLiveClubEventAudienceAccess } from "@/lib/events/club-event-participation-audience-access";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveClubCommunicationAuthorization } from "@/lib/communication/club/club-communication-authorization";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
import { resolveTenantKey } from "@/lib/spielbetrieb/domain-audience/spielbetrieb-team-authorization";

export function permissionKeysIncludeClubEventAudienceView(
  permissionKeys: ReadonlySet<string>,
): boolean {
  return (
    permissionKeys.has(PERMISSIONS.EVENTS_VIEW) || permissionKeys.has(PERMISSIONS.EVENTS_MANAGE)
  );
}

export function permissionKeysIncludeClubEventAudienceManage(
  permissionKeys: ReadonlySet<string>,
): boolean {
  return permissionKeys.has(PERMISSIONS.EVENTS_MANAGE);
}

type EventAudienceActor = {
  tenantId: string;
  userId: string;
  // An already narrowed caller context may restrict discovery, never grant
  // access. The current exact-tenant database rights remain authoritative.
  permissionKeys?: ReadonlySet<string>;
};

export async function canDiscoverClubEventAudience(input: EventAudienceActor): Promise<boolean> {
  if (input.permissionKeys && !permissionKeysIncludeClubEventAudienceView(input.permissionKeys)) return false;
  return (await readLiveClubEventAudienceAccess(input.tenantId, input.userId)).canView;
}

export async function assertClubEventAudienceView(input: EventAudienceActor): Promise<void> {
  if (!await canDiscoverClubEventAudience(input)) {
    throw new TeamCommunicationForbiddenError("EVENTS_AUDIENCE_VIEW_DENIED");
  }
}

export async function assertClubEventAudienceManage(input: EventAudienceActor): Promise<void> {
  if ((input.permissionKeys && !permissionKeysIncludeClubEventAudienceManage(input.permissionKeys))
      || !(await readLiveClubEventAudienceAccess(input.tenantId, input.userId)).canManage) {
    throw new TeamCommunicationForbiddenError("EVENTS_AUDIENCE_MANAGE_DENIED");
  }
}

/** Manual Erinnerung uses club communication send (COMM-11), separate from EVENTS_MANAGE alone. */
export async function assertClubEventParticipationReminderSend(input: EventAudienceActor): Promise<void> {
  await assertClubEventAudienceManage(input);
  const tenantKey = await resolveTenantKey(input.tenantId);
  const clubAuth = await resolveClubCommunicationAuthorization({
    tenantId: input.tenantId,
    tenantKey,
    userId: input.userId,
  });
  if (!clubAuth.canSend) {
    throw new TeamCommunicationForbiddenError("EVENTS_PARTICIPATION_REMINDER_SEND_DENIED");
  }
}
