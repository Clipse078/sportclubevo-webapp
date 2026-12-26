import type { CommunicationHubCapabilityAccess } from "@/lib/communication/hub-access";

const base = "/dashboard/communication";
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
