import type { SceStatusTone } from "./status-tone";
import type { RequestState } from "@/lib/club-operations/workflows";

/** State codes are independent of translated copy and never inferred from partial text. */
const deliveryTones: Readonly<Record<string, SceStatusTone>> = {
  PREPARED: "open",
  SENDING: "progress",
  UNCERTAIN: "waiting",
  SENT: "success",
  HELD: "waiting",
  ANSWERED: "success",
  EXPIRED: "danger",
  CANCELLED: "neutral",
};

export function consentDeliveryTone(state: string): SceStatusTone {
  return Object.hasOwn(deliveryTones, state) ? deliveryTones[state] : "neutral";
}

const requestTones: Readonly<Record<RequestState, SceStatusTone>> = {
  draft: "neutral",
  submitted: "open",
  returned: "waiting",
  approved: "success",
  rejected: "danger",
  withdrawn: "neutral",
};

export function requestStatusTone(state: RequestState, archived = false): SceStatusTone {
  return archived ? "neutral" : requestTones[state];
}

/** Consent audit shows a historical decision, never a current publication permission. */
export function historicalConsentTone(decision: string): SceStatusTone {
  switch (decision) {
    case "Erteilt": return "success";
    case "Abgelehnt":
    case "Widerrufen": return "danger";
    default: return "neutral";
  }
}

export function requestDeadlineTone(deadline: { expired: boolean; today: boolean }): SceStatusTone | undefined {
  return deadline.expired ? "danger" : deadline.today ? "waiting" : undefined;
}

export function requestNoticeTone(code: string): SceStatusTone {
  if (code === "assigned" || code === "batch") return "success";
  if (code === "unchanged") return "neutral";
  if (code === "inactive" || code === "decision") return "danger";
  return "waiting";
}
