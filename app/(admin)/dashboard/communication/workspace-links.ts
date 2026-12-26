import type { CommunicationHubCapabilityAccess } from "@/lib/communication/hub-access";

const base = "/dashboard/communication";
export const inboxPath = base + "/inbox";
export const dispatchPath = base + "/mitteilungen";
export const directComposePath = inboxPath + "/new";
export const dispatchComposePath = dispatchPath + "/new";
export const sections = [
  ["inbox", "Posteingang"],
  ["mitteilungen", "Versand"],
  ["kampagnen", "Kampagnen"],
  ["zielgruppen", "Zielgruppen"],
] as const;

export function communicationLinks(access: CommunicationHubCapabilityAccess) {
  return sections.filter(([key]) => access[key]).map(([key, label]) => ({
    key, label, href: base + "/" + key,
  }));
}

export function communicationStart(access: CommunicationHubCapabilityAccess) {
  return communicationLinks(access)[0]?.href ??
    (access.vorlagen ? base + "/vorlagen" : access.emailSender ? base + "/email-sender" : null);
}

/** Each surface exposes one new-message entry. Both canonical composer URLs remain available. */
export function communicationComposeLink(path: string, canCompose: boolean, canDirect: boolean) {
  if (!path || path === base || path === directComposePath || path === dispatchComposePath) return null;
  if (path === dispatchPath && canCompose) return null;
  const inInbox = path === inboxPath || path.startsWith(inboxPath + "/");
  if (canDirect && (inInbox || !canCompose)) return directComposePath;
  return canCompose ? dispatchComposePath : null;
}
