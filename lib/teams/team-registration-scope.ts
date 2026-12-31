import type { Session } from "next-auth";

export const TEAM_REGISTRATION_SCOPE_HEADER = "x-sce-team-registration-context";
export const TEAM_REGISTRATION_CONTEXT_CHANGED = "REGISTRATION_CONTEXT_CHANGED";

/** The client value binds a form to its original own session. This is not
 * authentication: the server still obtains and verifies all authority itself. */
export function teamRegistrationScopeKey(user: Session["user"]) {
  return encodeURIComponent(JSON.stringify([user.id,user.activeTenantId,user.activeMembershipId]));
}
