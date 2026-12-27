import { getRuntimeEnvironment } from "@/lib/env";
import { TeamCommunicationValidationError } from "@/lib/communication/team/team-communication-errors";

// In isolated acceptance, no transport, scheduled execution or even in-app
// publication is allowed. Check server runtime, independently of UI controls
// and the general external-provider allowlist. The APP_ENV check also fails
// closed if a custom environment is temporarily misconfigured.
export function communicationIsDraftOnly():boolean {
  return getRuntimeEnvironment().isAcceptance || process.env.APP_ENV?.trim().toLowerCase()==="acceptance";
}

export const ACCEPTANCE_DRAFT_ONLY_NOTICE="In dieser Testumgebung können Entwürfe gespeichert werden. Veröffentlichung und Versand sind gesperrt.";

export function assertCommunicationPublicationAllowed():void {
  if(communicationIsDraftOnly())throw new TeamCommunicationValidationError(ACCEPTANCE_DRAFT_ONLY_NOTICE);
}
